import { randomUUID } from "node:crypto";
import {
  cancelOrderInputSchema,
  orderHistoryQuerySchema,
  orderHistoryResponseSchema,
  orderIdSchema,
  orderSummarySchema,
  orderTrackingSchema,
  type Identity,
  type OrderEventView,
  type OrderHistoryResponse,
  type OrderStatus,
  type OrderTracking,
  type OrderTransitionSource,
} from "@twiggy/shared";
import { CartError } from "../cart/validation.js";
import { locked, replay, type Tx } from "../checkout/transaction.js";
import {
  assertCanCancel,
  eventSequenceForTransition,
  isCancellationEligible,
  isTerminalStatus,
} from "./state-machine.js";

type OrderRow = {
  id: string;
  owner: string;
  restaurant: unknown;
  address: unknown;
  subtotal: number;
  fee: number;
  total: number;
  eta: number;
  placed: Date;
  updatedAt: Date;
  acceptedAt: Date | null;
  preparingAt: Date | null;
  outForDeliveryAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  status: OrderStatus;
  nextStatus: OrderStatus | null;
  nextTransitionAt: Date | null;
  simulationAccelerated: boolean;
  items: { quantity: number; snapshot: unknown }[];
  events?: {
    eventId: string;
    sequence: number;
    previousStatus: OrderStatus | null;
    status: OrderStatus;
    created: Date;
    source: OrderTransitionSource;
    reason: string | null;
  }[];
};

function parseOrderId(raw: unknown): string {
  const parsed = orderIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CartError(400, "INVALID_ORDER_ID", "Provide a valid order identifier.");
  }
  return parsed.data.toLowerCase();
}

function projectDelivery(address: unknown) {
  if (!address || typeof address !== "object" || Array.isArray(address)) {
    throw new Error("Invalid order address snapshot");
  }
  const a = address as Record<string, unknown>;
  return {
    city: a.city,
    label: a.label ?? null,
    simulated: Boolean(a.simulated),
  };
}

function projectTracking(row: OrderRow): OrderTracking {
  const events: OrderEventView[] = (row.events ?? [])
    .slice()
    .sort((a, b) => a.sequence - b.sequence || a.created.getTime() - b.created.getTime())
    .map((e) => ({
      eventId: e.eventId,
      sequence: e.sequence,
      previousStatus: e.previousStatus,
      status: e.status,
      timestamp: e.created.toISOString(),
      source: e.source,
      reason: e.reason,
    }));

  return orderTrackingSchema.parse({
    orderId: row.id,
    restaurant: row.restaurant,
    delivery: projectDelivery(row.address),
    items: row.items.map((item) => item.snapshot),
    subtotal: row.subtotal,
    deliveryFee: row.fee,
    total: row.total,
    etaMinutes: row.eta,
    status: row.status,
    nextStatus: row.nextStatus,
    nextTransitionAt: row.nextTransitionAt ? row.nextTransitionAt.toISOString() : null,
    simulationAccelerated: row.simulationAccelerated,
    simulatorScheduled: Boolean(row.nextTransitionAt && !isTerminalStatus(row.status)),
    timestamps: {
      placedAt: row.placed.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
      preparingAt: row.preparingAt ? row.preparingAt.toISOString() : null,
      outForDeliveryAt: row.outForDeliveryAt ? row.outForDeliveryAt.toISOString() : null,
      deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    },
    timeline: events,
    cancellationEligible: isCancellationEligible(row.status),
    cancellationReason: row.cancellationReason,
  });
}

async function loadOrderWithDetails(
  tx: Tx,
  orderId: string,
  owner: string,
): Promise<OrderRow | null> {
  const row = await tx.order.findUnique({
    where: { id: orderId, owner },
    include: {
      items: { orderBy: { dishId: "asc" } },
      events: { orderBy: { sequence: "asc" } },
    },
  });
  return row;
}

export function createOrderLifecycleService({
  clock = () => new Date(),
  run = locked,
}: {
  clock?: () => Date;
  run?: typeof locked;
} = {}) {
  return {
    async listOrders(who: Identity, query: unknown = {}): Promise<OrderHistoryResponse> {
      const parsed = orderHistoryQuerySchema.safeParse(query);
      if (!parsed.success) {
        throw new CartError(400, "INVALID_REQUEST", "Check pagination parameters.");
      }
      const { page, limit } = parsed.data;
      const skip = (page - 1) * limit;

      return run(who.id, async (tx) => {
        const [total, rows] = await Promise.all([
          tx.order.count({ where: { owner: who.id } }),
          tx.order.findMany({
            where: { owner: who.id },
            orderBy: [{ placed: "desc" }, { id: "desc" }],
            skip,
            take: limit,
            include: { items: { select: { quantity: true } } },
          }),
        ]);
        const items = rows.map((row) =>
          orderSummarySchema.parse({
            orderId: row.id,
            restaurant: row.restaurant,
            delivery: projectDelivery(row.address),
            itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
            subtotal: row.subtotal,
            deliveryFee: row.fee,
            total: row.total,
            etaMinutes: row.eta,
            status: row.status,
            placedAt: row.placed.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
            deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
            cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
            cancellationEligible: isCancellationEligible(row.status),
            cancellationReason: row.cancellationReason,
            simulationAccelerated: row.simulationAccelerated,
          }),
        );
        const totalPages = Math.ceil(total / limit);
        return orderHistoryResponseSchema.parse({
          items,
          pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
          },
        });
      });
    },

    async trackOrder(who: Identity, rawOrderId: unknown): Promise<OrderTracking> {
      const orderId = parseOrderId(rawOrderId);
      return run(
        who.id,
        async (tx) => {
          const row = await loadOrderWithDetails(tx, orderId, who.id);
          if (!row) {
            throw new CartError(404, "ORDER_NOT_FOUND", "Order unavailable.");
          }
          return projectTracking(row);
        },
        "RepeatableRead",
      );
    },

    async cancelOrder(
      who: Identity,
      rawOrderId: unknown,
      input: unknown = {},
      key?: string,
    ): Promise<OrderTracking> {
      const orderId = parseOrderId(rawOrderId);
      const parsed = cancelOrderInputSchema.safeParse(input === undefined ? {} : input);
      if (!parsed.success) {
        throw new CartError(400, "INVALID_CANCEL_REQUEST", "Check cancellation fields.");
      }
      const reason = parsed.data.reason ?? null;

      return run(who.id, (tx) =>
        replay(
          tx,
          who.id,
          "cancel",
          key,
          { orderId, reason },
          (x) => orderTrackingSchema.parse(x),
          async () => {
            // Bounded retry allows PLACED -> ACCEPTED concurrent race to complete as ACCEPTED -> CANCELLED
            // while avoiding FOR UPDATE RLS hiding non-cancellable states (PREPARING/DELIVERED/CANCELLED).
            for (let attempt = 0; attempt < 2; attempt++) {
              const current = await tx.order.findUnique({
                where: { id: orderId, owner: who.id },
                select: {
                  id: true,
                  owner: true,
                  status: true,
                  placed: true,
                  updatedAt: true,
                },
              });
              if (!current) {
                throw new CartError(404, "ORDER_NOT_FOUND", "Order unavailable.");
              }
              assertCanCancel(current.status);

              const cancelledAt = new Date(
                Math.max(clock().getTime(), current.updatedAt.getTime(), current.placed.getTime()),
              );
              const updated = await tx.order.updateMany({
                where: {
                  id: orderId,
                  owner: who.id,
                  status: current.status,
                },
                data: {
                  status: "CANCELLED",
                  updatedAt: cancelledAt,
                  cancelledAt,
                  cancellationReason: reason,
                  nextStatus: null,
                  nextTransitionAt: null,
                },
              });
              if (updated.count === 1) {
                const sequence = eventSequenceForTransition(current.status, "CANCELLED");
                await tx.orderEvent.create({
                  data: {
                    orderId,
                    status: "CANCELLED",
                    created: cancelledAt,
                    eventId: randomUUID(),
                    sequence,
                    previousStatus: current.status,
                    source: "user",
                    reason,
                  },
                });
                const refreshed = await loadOrderWithDetails(tx, orderId, who.id);
                if (!refreshed) {
                  throw new CartError(404, "ORDER_NOT_FOUND", "Order unavailable.");
                }
                return projectTracking(refreshed);
              }
              // Concurrent transition won the row; loop once to re-read winning state and either
              // cancel from ACCEPTED or return the exact conflict (ORDER_NOT_CANCELLABLE / ORDER_ALREADY_CANCELLED).
            }
            const latest = await tx.order.findUnique({
              where: { id: orderId, owner: who.id },
              select: { status: true },
            });
            if (!latest) {
              throw new CartError(404, "ORDER_NOT_FOUND", "Order unavailable.");
            }
            assertCanCancel(latest.status);
            throw new CartError(
              409,
              "ORDER_STATE_CHANGED",
              "Order state changed concurrently. Refresh and try again.",
            );
          },
          clock,
        ),
      );
    },
  };
}

export type OrderLifecycleService = ReturnType<typeof createOrderLifecycleService>;
