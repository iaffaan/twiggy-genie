import { z } from "zod";
export const healthSchema = z.strictObject({
  status: z.literal("ok"),
  service: z.literal("twiggy-api"),
  timestamp: z.iso.datetime(),
  version: z.string().min(1),
});
export type HealthResponse = z.infer<typeof healthSchema>;
export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
export * from "./identity.js";
export * from "./commerce.js";
export * from "./cart.js";

export * from "./checkout.js";
export * from "./lifecycle.js";

export * from "./time.js";
export * from "./location.js";
export * from "./agent.js";
export * from "./preferences.js";
