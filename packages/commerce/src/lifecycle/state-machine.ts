import type { OrderStatus, OrderTransitionSource } from "@twiggy/shared";
import { CartError } from "../cart/validation.js";

export const LIFECYCLE_PROGRESSION: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const TERMINAL_STATUSES: ReadonlySet<OrderStatus> = new Set(["DELIVERED", "CANCELLED"]);
export const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set(["PLACED", "ACCEPTED"]);

const ALLOWED_SIMULATOR_NEXT: Readonly<Partial<Record<OrderStatus, OrderStatus>>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};

const ALLOWED_TRANSITIONS: Readonly<Record<OrderStatus, ReadonlySet<OrderStatus>>> = {
  PLACED: new Set(["ACCEPTED", "CANCELLED"]),
  ACCEPTED: new Set(["PREPARING", "CANCELLED"]),
  PREPARING: new Set(["OUT_FOR_DELIVERY"]),
  OUT_FOR_DELIVERY: new Set(["DELIVERED"]),
  DELIVERED: new Set(),
  CANCELLED: new Set(),
};

const PROGRESSION_SEQUENCE: Readonly<Record<Exclude<OrderStatus, "CANCELLED">, number>> = {
  PLACED: 1,
  ACCEPTED: 2,
  PREPARING: 3,
  OUT_FOR_DELIVERY: 4,
  DELIVERED: 5,
};

export function isTerminalStatus(status: OrderStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function isCancellationEligible(status: OrderStatus): boolean {
  return CANCELLABLE_STATUSES.has(status);
}

export function nextSimulatorStatus(status: OrderStatus): OrderStatus | null {
  return ALLOWED_SIMULATOR_NEXT[status] ?? null;
}

export function canTransition(
  from: OrderStatus,
  to: OrderStatus,
  source: OrderTransitionSource,
): boolean {
  if (!ALLOWED_TRANSITIONS[from].has(to)) return false;
  if (source === "checkout") return false;
  if (source === "simulator") return ALLOWED_SIMULATOR_NEXT[from] === to;
  if (source === "user") return to === "CANCELLED" && CANCELLABLE_STATUSES.has(from);
  return false;
}

export function eventSequenceForTransition(
  previousStatus: OrderStatus | null,
  newStatus: OrderStatus,
): number {
  if (newStatus === "PLACED") {
    if (previousStatus !== null) {
      throw new CartError(409, "INVALID_ORDER_TRANSITION", "PLACED can only be the initial event.");
    }
    return 1;
  }
  if (newStatus === "CANCELLED") {
    if (previousStatus === "PLACED") return 2;
    if (previousStatus === "ACCEPTED") return 3;
    throw new CartError(
      409,
      "ORDER_NOT_CANCELLABLE",
      "Order cannot be cancelled after preparation starts.",
    );
  }
  const expected = previousStatus ? ALLOWED_SIMULATOR_NEXT[previousStatus] : null;
  if (expected !== newStatus) {
    throw new CartError(
      409,
      "INVALID_ORDER_TRANSITION",
      `Invalid order status transition from ${previousStatus ?? "none"} to ${newStatus}.`,
    );
  }
  return PROGRESSION_SEQUENCE[newStatus];
}

export function assertCanCancel(status: OrderStatus): void {
  if (status === "CANCELLED") {
    throw new CartError(409, "ORDER_ALREADY_CANCELLED", "This order has already been cancelled.");
  }
  if (status === "DELIVERED") {
    throw new CartError(409, "ORDER_ALREADY_DELIVERED", "Delivered orders cannot be cancelled.");
  }
  if (!CANCELLABLE_STATUSES.has(status)) {
    throw new CartError(
      409,
      "ORDER_NOT_CANCELLABLE",
      "Orders cannot be cancelled after preparation has started.",
    );
  }
}

export function assertValidTransition(
  from: OrderStatus,
  to: OrderStatus,
  source: OrderTransitionSource,
): number {
  if (!canTransition(from, to, source)) {
    if (to === "CANCELLED") assertCanCancel(from);
    throw new CartError(
      409,
      "INVALID_ORDER_TRANSITION",
      `Order cannot transition from ${from} to ${to} via ${source}.`,
    );
  }
  return eventSequenceForTransition(from, to);
}
