import { randomBytes, randomUUID } from "node:crypto";
import {
  approvalInput,
  browserApprovalProofInput,
  browserApprovalResponseSchema,
  challengeSchema,
  orderIdSchema,
  pendingApprovalResponseSchema,
  placementInput,
  previewInput,
  receiptSchema,
  rejectApprovalInput,
  rejectApprovalResponseSchema,
  type Identity,
  type PendingApprovalResponse,
  type Receipt,
} from "@twiggy/shared";
import { baseline, type Policy } from "../policy.js";
import { CartError } from "../cart/validation.js";
import { makeTxAdapter } from "../cart/repository.js";
import { snapshot, conflict, display } from "./preview.js";
import { locked, replay, digest, seconds, type Tx } from "./transaction.js";
import {
  stageDeltas,
  initialTransitionAt,
  readSimulatorSchedule,
  validateSimulatorSchedule,
  type SimulatorSchedule,
} from "../lifecycle/simulator.js";

const secret = () => randomBytes(32).toString("base64url");
function invalid(): never {
  throw new CartError(
    404,
    "INVALID_CONFIRMATION",
    "Confirmation unavailable. Request a new preview.",
  );
}
function confirmation(input: unknown) {
  const parsed = placementInput.safeParse(input);
  if (!parsed.success)
    throw new CartError(
      400,
      input && typeof input === "object" && "confirmationId" in input
        ? "INVALID_CONFIRMATION"
        : "CONFIRMATION_REQUIRED",
      "Provide only the current confirmation identifier.",
    );
  return parsed.data.confirmationId;
}
export function checkout({
  clock = () => new Date(),
  policy = baseline,
  ttl = seconds("CHECKOUT_TTL_SECONDS", 300),
  run = locked,
  schedule,
}: {
  clock?: () => Date;
  policy?: Policy;
  ttl?: number;
  run?: typeof locked;
  schedule?: SimulatorSchedule;
} = {}) {
  const activeSchedule = schedule
    ? validateSimulatorSchedule(schedule)
    : readSimulatorSchedule(process.env);
  async function resolve(tx: Tx, who: Identity, token: string) {
    const p = await tx.orderPreview.findUnique({ where: { digest: digest(token), owner: who.id } });
    if (!p) invalid();
    if (p.consumed) conflict("CONFIRMATION_ALREADY_USED");
    if (p.invalidated) conflict("PREVIEW_INVALIDATED");
    const checkTime = () => {
      const now = clock();
      if (now >= p.expires)
        conflict(p.confirmed ? "HIGH_VALUE_APPROVAL_EXPIRED" : "CONFIRMATION_EXPIRED");
      return now;
    };
    checkTime();
    const state = await snapshot(tx, who, policy, undefined, p);
    const now = checkTime();
    if (p.total !== state.summary.total) conflict("PRICE_CHANGED");
    const where = {
      id: p.id,
      owner: who.id,
      consumed: null,
      invalidated: null,
      expires: { gt: now },
    };
    return { p, state, now, where };
  }
  return {
    async preview(who: Identity, input: unknown) {
      const parsed = previewInput.safeParse(input);
      if (!parsed.success)
        throw new CartError(400, "INVALID_PREVIEW", "Only expectedCartVersion is optional.");
      return run(who.id, async (tx) => {
        const state = await snapshot(tx, who, policy, parsed.data.expectedCartVersion);
        const owner = who.id;
        await tx.orderPreview.updateMany({
          where: { owner, consumed: null, invalidated: null },
          data: { invalidated: clock() },
        });
        const created = clock(),
          expires = new Date(created.getTime() + ttl * 1000);
        const confirmationId = secret();
        await tx.orderPreview.create({
          data: {
            id: randomUUID(),
            owner,
            cartId: state.cart.id,
            version: state.cart.version,
            created,
            expires,
            total: state.summary.total,
            digest: digest(confirmationId),
            snapshot: state.binding,
          },
        });
        return display(state, confirmationId, expires);
      });
    },
    async confirm(who: Identity, input: unknown) {
      const token = confirmation(input);
      return run(who.id, async (tx) => {
        const { p, state, now, where } = await resolve(tx, who, token);
        if (!state.value.requiresHighValueApproval || p.confirmed)
          conflict("INVALID_APPROVAL_STATE");
        const challengeId = secret();
        const changed = await tx.orderPreview.updateMany({
          where: { ...where, confirmed: null },
          data: { confirmed: now, challenge: digest(challengeId) },
        });
        if (changed.count !== 1) conflict("PREVIEW_INVALIDATED");
        return challengeSchema.parse({
          challengeId,
          amount: p.total,
          expiresAt: p.expires.toISOString(),
        });
      });
    },
    // subject must come from a trusted reauthentication adapter, never from caller JSON.
    async approve(who: Identity, input: unknown, subject: string) {
      const request = approvalInput.safeParse(input);
      if (!request.success || who.kind !== "registered" || !subject) conflict("INVALID_APPROVAL");
      const { challengeId, amount, confirmationId } = request.data;
      return run(who.id, async (tx) => {
        const { p, state, now, where } = await resolve(tx, who, confirmationId);
        if (
          state.subject !== subject ||
          !state.value.requiresHighValueApproval ||
          !p.confirmed ||
          p.approved ||
          p.challenge !== digest(challengeId) ||
          amount !== p.total
        )
          conflict("INVALID_APPROVAL");
        const changed = await tx.orderPreview.updateMany({
          where: { ...where, approved: null, challenge: p.challenge },
          data: { approved: now },
        });
        if (changed.count !== 1) conflict("INVALID_APPROVAL");
        return { status: "APPROVED" as const };
      });
    },
    async pendingApproval(who: Identity): Promise<PendingApprovalResponse> {
      if (who.kind !== "registered") conflict("INVALID_APPROVAL");
      return run(who.id, async (tx) => {
        const p = await tx.orderPreview.findFirst({
          where: {
            owner: who.id,
            total: { gt: 2000 },
            consumed: null,
            invalidated: null,
          },
          orderBy: { created: "desc" },
        });
        if (!p) return pendingApprovalResponseSchema.parse({ status: "NONE" });
        const now = clock();
        if (now >= p.expires) {
          return pendingApprovalResponseSchema.parse({
            status: "EXPIRED",
            previewId: p.id,
            amount: p.total,
            expiresAt: p.expires.toISOString(),
          });
        }
        try {
          const state = await snapshot(tx, who, policy, undefined, p);
          if (clock() >= p.expires) {
            return pendingApprovalResponseSchema.parse({
              status: "EXPIRED",
              previewId: p.id,
              amount: p.total,
              expiresAt: p.expires.toISOString(),
            });
          }
          if (p.total !== state.summary.total || !state.value.requiresHighValueApproval) {
            return pendingApprovalResponseSchema.parse({
              status: "INVALIDATED",
              previewId: p.id,
              code: "PRICE_CHANGED",
              message: "Order terms changed. Please request a new preview.",
            });
          }
          return pendingApprovalResponseSchema.parse({
            status: p.approved ? "APPROVED" : p.confirmed ? "CHALLENGED" : "PENDING",
            previewId: p.id,
            cartVersion: state.cart.version,
            expiresAt: p.expires.toISOString(),
            warnings: state.value.warnings,
            ...state.summary,
          });
        } catch (err) {
          if (err instanceof CartError) {
            return pendingApprovalResponseSchema.parse({
              status: "INVALIDATED",
              previewId: p.id,
              code: err.code,
              message: err.message,
            });
          }
          throw err;
        }
      });
    },
    // subject must come from a trusted reauthentication adapter, never from caller JSON.
    async approvePending(who: Identity, input: unknown, subject: string) {
      const request = browserApprovalProofInput.safeParse(input);
      if (!request.success || who.kind !== "registered" || !subject) conflict("INVALID_APPROVAL");
      const { previewId, amount } = request.data;
      return run(who.id, async (tx) => {
        const p = await tx.orderPreview.findUnique({ where: { id: previewId, owner: who.id } });
        if (!p) invalid();
        if (p.consumed) conflict("CONFIRMATION_ALREADY_USED");
        if (p.invalidated) conflict("PREVIEW_INVALIDATED");
        if (p.approved) conflict("INVALID_APPROVAL_STATE");
        const checkTime = () => {
          const now = clock();
          if (now >= p.expires)
            conflict(p.confirmed ? "HIGH_VALUE_APPROVAL_EXPIRED" : "CONFIRMATION_EXPIRED");
          return now;
        };
        checkTime();
        const state = await snapshot(tx, who, policy, undefined, p);
        const now = checkTime();
        if (
          state.subject !== subject ||
          !state.value.requiresHighValueApproval ||
          p.total !== state.summary.total ||
          amount !== p.total
        ) {
          conflict("INVALID_APPROVAL");
        }
        const changed = await tx.orderPreview.updateMany({
          where: {
            id: p.id,
            owner: who.id,
            approved: null,
            consumed: null,
            invalidated: null,
            expires: { gt: now },
          },
          data: {
            confirmed: p.confirmed ?? now,
            challenge: p.challenge ?? digest(secret()),
            approved: now,
          },
        });
        if (changed.count !== 1) conflict("INVALID_APPROVAL");
        return browserApprovalResponseSchema.parse({
          status: "APPROVED",
          previewId: p.id,
          amount: p.total,
          expiresAt: p.expires.toISOString(),
        });
      });
    },
    async rejectPending(who: Identity, input: unknown) {
      const request = rejectApprovalInput.safeParse(input);
      if (!request.success || who.kind !== "registered") conflict("INVALID_APPROVAL");
      const { previewId } = request.data;
      return run(who.id, async (tx) => {
        const p = await tx.orderPreview.findUnique({ where: { id: previewId, owner: who.id } });
        if (!p) invalid();
        if (p.consumed) conflict("CONFIRMATION_ALREADY_USED");
        if (p.invalidated) conflict("PREVIEW_INVALIDATED");
        const now = clock();
        const changed = await tx.orderPreview.updateMany({
          where: { id: p.id, owner: who.id, consumed: null, invalidated: null },
          data: { invalidated: now },
        });
        if (changed.count !== 1) conflict("PREVIEW_INVALIDATED");
        return rejectApprovalResponseSchema.parse({
          status: "REJECTED",
          previewId: p.id,
        });
      });
    },
    async place(who: Identity, input: unknown, key?: string) {
      const token = confirmation(input);
      return run(who.id, (tx) =>
        replay(
          tx,
          who.id,
          "place",
          key,
          { digest: digest(token) },
          (x) => receiptSchema.parse(x),
          async () => {
            const { p, state, now, where } = await resolve(tx, who, token);
            if (state.value.requiresHighValueApproval && (!p.approved || !p.confirmed))
              throw new CartError(
                409,
                "HIGH_VALUE_APPROVAL_REQUIRED",
                "Confirm the amount separately in a trusted registered session.",
              );
            const changed = await tx.orderPreview.updateMany({
              where,
              data: { confirmed: p.confirmed ?? now, consumed: now },
            });
            if (changed.count !== 1) conflict("CONFIRMATION_ALREADY_USED");
            const orderId = randomUUID();
            const receipt = receiptSchema.parse({
              ...state.summary,
              orderId,
              status: "PLACED",
              placedAt: now.toISOString(),
            });
            await purchase(
              tx,
              who.id,
              p.id,
              state.cart.id,
              state.cart.version,
              state.address,
              receipt,
              activeSchedule,
            );
            const cart = makeTxAdapter(tx);
            if ((await cart.deleteAllItems(state.cart.id)) !== receipt.items.length)
              conflict("CART_CHANGED");
            await cart.updateCart(state.cart.id, {
              version: p.version + 1,
              restaurant_id: null,
              explicit_budget: null,
              extra_allergens: [],
              extra_diet: null,
            });
            return receipt;
          },
          clock,
        ),
      );
    },
    async receipt(who: Identity, orderId: unknown) {
      const id = orderIdSchema.safeParse(orderId);
      if (!id.success) throw new CartError(404, "ORDER_NOT_FOUND", "Receipt unavailable.");
      return run(who.id, async (tx) => {
        const row = await tx.order.findUnique({
          where: { id: id.data, owner: who.id },
          include: { items: { orderBy: { dishId: "asc" } } },
        });
        if (!row) throw new CartError(404, "ORDER_NOT_FOUND", "Receipt unavailable.");
        const a = row.address;
        if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("Invalid snapshot");
        return receiptSchema.parse({
          orderId: row.id,
          restaurant: row.restaurant,
          delivery: { city: a.city, label: a.label, simulated: a.simulated },
          items: row.items.map((i) => i.snapshot),
          subtotal: row.subtotal,
          deliveryFee: row.fee,
          total: row.total,
          etaMinutes: row.eta,
          status: "PLACED",
          placedAt: row.placed.toISOString(),
        });
      });
    },
  };
}
async function purchase(
  tx: Tx,
  owner: string,
  previewId: string,
  cartId: string,
  version: number,
  address: Awaited<ReturnType<typeof snapshot>>["address"],
  receipt: Receipt,
  schedule: SimulatorSchedule,
) {
  const { orderId, restaurant, total, subtotal, deliveryFee, etaMinutes, items } = receipt;
  const placed = new Date(receipt.placedAt);
  const delays = stageDeltas(schedule);
  await tx.order.create({
    data: {
      id: orderId,
      owner,
      previewId,
      cartId,
      version,
      restaurant,
      address,
      subtotal,
      fee: deliveryFee,
      total,
      eta: etaMinutes,
      placed,
      updatedAt: placed,
      status: "PLACED",
      nextStatus: "ACCEPTED",
      nextTransitionAt: initialTransitionAt(placed, schedule),
      simulationAccelerated: true,
      stageSeconds: [
        delays.acceptedToPreparingSec,
        delays.preparingToOutSec,
        delays.outToDeliveredSec,
      ],
    },
  });
  await tx.orderItem.createMany({
    data: items.map((item) => ({
      orderId,
      dishId: item.dishId,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      subtotal: item.subtotal,
      snapshot: item,
    })),
  });
  await tx.orderEvent.create({ data: { orderId, status: "PLACED", created: placed } });
}
