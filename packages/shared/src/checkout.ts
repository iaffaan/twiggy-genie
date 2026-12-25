import { z } from "zod";
import { cartVersionSchema, cartItemResponseSchema, cartWarningSchema } from "./cart.js";
import { restaurantId } from "./commerce.js";
import { cities, loginSchema } from "./identity.js";

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
export const previewInput = z.strictObject({ expectedCartVersion: cartVersionSchema.optional() });
const opaque = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const placementInput = z.strictObject({ confirmationId: opaque });
export const approvalInput = placementInput.extend({
  challengeId: opaque,
  amount: z.int().min(2001),
});
export const reauthenticationInput = approvalInput.extend(loginSchema.shape);
const money = z.int().nonnegative();
const summary = z.strictObject({
  restaurant: z.strictObject({ id: restaurantId, name: z.string() }),
  delivery: z.strictObject({
    city: z.enum(cities),
    label: z.string().nullable(),
    simulated: z.boolean(),
  }),
  items: z
    .array(
      cartItemResponseSchema.extend({
        name: z.string(),
        unitPrice: money,
        subtotal: money,
        eligible: z.literal(true),
      }),
    )
    .min(1),
  subtotal: money,
  deliveryFee: money,
  total: money,
  etaMinutes: money,
});
export const previewResponse = summary.extend({
  cartVersion: cartVersionSchema,
  confirmationId: opaque,
  expiresAt: z.iso.datetime(),
  requiresConfirmation: z.literal(true),
  requiresHighValueApproval: z.boolean(),
  warnings: z.array(cartWarningSchema),
});
export const receiptSchema = summary.extend({
  orderId: z.uuid(),
  placedAt: z.iso.datetime(),
  status: z.literal("PLACED"),
});
export const challengeSchema = z.strictObject({
  challengeId: opaque,
  amount: money,
  expiresAt: z.iso.datetime(),
});
export const orderIdSchema = z.uuid();
export type Receipt = z.infer<typeof receiptSchema>;

export const browserApprovalProofInput = z.strictObject({
  previewId: z.uuid(),
  amount: z.int().min(2001),
});
export const browserApprovalInput = browserApprovalProofInput.extend(loginSchema.shape);
export const rejectApprovalInput = z.strictObject({
  previewId: z.uuid(),
});
export const pendingApprovalSummarySchema = summary.extend({
  previewId: z.uuid(),
  cartVersion: cartVersionSchema,
  expiresAt: z.iso.datetime(),
  warnings: z.array(cartWarningSchema),
});
export const pendingApprovalResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("NONE") }),
  z.strictObject({
    status: z.literal("EXPIRED"),
    previewId: z.uuid(),
    amount: money,
    expiresAt: z.iso.datetime(),
  }),
  z.strictObject({
    status: z.literal("INVALIDATED"),
    previewId: z.uuid(),
    code: z.string().min(1),
    message: z.string().min(1),
  }),
  pendingApprovalSummarySchema.extend({ status: z.literal("PENDING") }),
  pendingApprovalSummarySchema.extend({ status: z.literal("CHALLENGED") }),
  pendingApprovalSummarySchema.extend({ status: z.literal("APPROVED") }),
]);
export const browserApprovalResponseSchema = z.strictObject({
  status: z.literal("APPROVED"),
  previewId: z.uuid(),
  amount: money,
  expiresAt: z.iso.datetime(),
});
export const rejectApprovalResponseSchema = z.strictObject({
  status: z.literal("REJECTED"),
  previewId: z.uuid(),
});
export type PendingApprovalResponse = z.infer<typeof pendingApprovalResponseSchema>;
