import { z } from "zod";
import { cartItemResponseSchema } from "./cart.js";
import { paginationSchema, restaurantId } from "./commerce.js";
import { cities } from "./identity.js";

export const orderStatuses = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export const orderStatusSchema = z.enum(orderStatuses);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const orderTransitionSources = ["checkout", "simulator", "user"] as const;
export const orderTransitionSourceSchema = z.enum(orderTransitionSources);
export type OrderTransitionSource = z.infer<typeof orderTransitionSourceSchema>;

const money = z.int().nonnegative();

const queryInt = (min: number, max: number, fallback: number) =>
  z
    .union([z.string().regex(/^\d+$/).transform(Number), z.number()])
    .pipe(z.int().min(min).max(max))
    .default(fallback);

export const orderHistoryQuerySchema = z.strictObject({
  page: queryInt(1, 1000000, 1),
  limit: queryInt(1, 50, 20),
});
export type OrderHistoryQuery = z.infer<typeof orderHistoryQuerySchema>;

const safeReason = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((v) => Array.from(v).every((c) => c.charCodeAt(0) >= 32));

export const cancelOrderInputSchema = z.strictObject({
  reason: safeReason.optional(),
});
export type CancelOrderInput = z.infer<typeof cancelOrderInputSchema>;

export const orderEventSchema = z.strictObject({
  eventId: z.uuid(),
  sequence: z.int().min(1).max(5),
  previousStatus: orderStatusSchema.nullable(),
  status: orderStatusSchema,
  timestamp: z.iso.datetime(),
  source: orderTransitionSourceSchema,
  reason: z.string().min(1).max(300).nullable(),
});
export type OrderEventView = z.infer<typeof orderEventSchema>;

export const orderTimestampsSchema = z.strictObject({
  placedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullable(),
  preparingAt: z.iso.datetime().nullable(),
  outForDeliveryAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
});
export type OrderTimestamps = z.infer<typeof orderTimestampsSchema>;

const orderRestaurantSchema = z.strictObject({
  id: restaurantId,
  name: z.string(),
});

const orderDeliverySchema = z.strictObject({
  city: z.enum(cities),
  label: z.string().nullable(),
  simulated: z.boolean(),
});

const orderSnapshotItemSchema = cartItemResponseSchema.extend({
  name: z.string(),
  unitPrice: money,
  subtotal: money,
  eligible: z.literal(true),
});

export const orderTrackingSchema = z.strictObject({
  orderId: z.uuid(),
  restaurant: orderRestaurantSchema,
  delivery: orderDeliverySchema,
  items: z.array(orderSnapshotItemSchema).min(1),
  subtotal: money,
  deliveryFee: money,
  total: money,
  etaMinutes: money,
  status: orderStatusSchema,
  nextStatus: orderStatusSchema.nullable(),
  nextTransitionAt: z.iso.datetime().nullable(),
  simulationAccelerated: z.boolean(),
  simulatorScheduled: z.boolean(),
  timestamps: orderTimestampsSchema,
  timeline: z.array(orderEventSchema).min(1),
  cancellationEligible: z.boolean(),
  cancellationReason: z.string().min(1).max(300).nullable(),
});
export type OrderTracking = z.infer<typeof orderTrackingSchema>;

export const orderSummarySchema = z.strictObject({
  orderId: z.uuid(),
  restaurant: orderRestaurantSchema,
  delivery: orderDeliverySchema,
  itemCount: z.int().min(1),
  subtotal: money,
  deliveryFee: money,
  total: money,
  etaMinutes: money,
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  cancellationEligible: z.boolean(),
  cancellationReason: z.string().min(1).max(300).nullable(),
  simulationAccelerated: z.boolean(),
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;

export const orderHistoryResponseSchema = z.strictObject({
  items: z.array(orderSummarySchema),
  pagination: paginationSchema,
});
export type OrderHistoryResponse = z.infer<typeof orderHistoryResponseSchema>;

// Public live-tracking projection: strictly omits internal fields (`delivery.label`, `nextTransitionAt`).
export const publicOrderDeliverySchema = z.strictObject({
  city: z.enum(cities),
  simulated: z.boolean(),
});

export const publicOrderTrackingSchema = z.strictObject({
  orderId: z.uuid(),
  restaurant: orderRestaurantSchema,
  delivery: publicOrderDeliverySchema,
  items: z.array(orderSnapshotItemSchema).min(1),
  subtotal: money,
  deliveryFee: money,
  total: money,
  etaMinutes: money,
  status: orderStatusSchema,
  nextStatus: orderStatusSchema.nullable(),
  simulationAccelerated: z.boolean(),
  simulatorScheduled: z.boolean(),
  timestamps: orderTimestampsSchema,
  timeline: z.array(orderEventSchema).min(1),
  cancellationEligible: z.boolean(),
  cancellationReason: z.string().min(1).max(300).nullable(),
});
export type PublicOrderTracking = z.infer<typeof publicOrderTrackingSchema>;

export const orderStreamEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("snapshot"),
    lastEventId: z.int().nonnegative(),
    order: publicOrderTrackingSchema,
  }),
  z.strictObject({
    type: z.literal("status_update"),
    lastEventId: z.int().positive(),
    orderId: z.uuid(),
    event: orderEventSchema,
    status: orderStatusSchema,
    nextStatus: orderStatusSchema.nullable(),
    cancellationEligible: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("heartbeat"),
    timestamp: z.iso.datetime(),
  }),
  z.strictObject({
    type: z.literal("terminal"),
    lastEventId: z.int().nonnegative(),
    orderId: z.uuid(),
    status: z.enum(["DELIVERED", "CANCELLED"]),
    order: publicOrderTrackingSchema,
  }),
  z.strictObject({
    type: z.literal("error"),
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(300),
  }),
]);
export type OrderStreamEvent = z.infer<typeof orderStreamEventSchema>;

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}
