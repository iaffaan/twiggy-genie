import { z } from "zod";
import { dishId, restaurantId } from "./commerce.js";

export const PREFERENCE_RESET_OPERATION = "preferences.memory_reset";

const money = z.int().nonnegative();

export const preferenceMemoryCuisineSchema = z.strictObject({
  cuisine: z.string().min(1).max(80),
  orderCount: z.int().min(1),
});
export type PreferenceMemoryCuisine = z.infer<typeof preferenceMemoryCuisineSchema>;

export const preferenceMemoryRestaurantSchema = z.strictObject({
  id: restaurantId,
  name: z.string().min(1).max(120),
  cuisine: z.string().min(1).max(80),
  orderCount: z.int().min(1),
  lastOrderedAt: z.iso.datetime(),
});
export type PreferenceMemoryRestaurant = z.infer<typeof preferenceMemoryRestaurantSchema>;

export const preferenceMemoryDishSchema = z.strictObject({
  id: dishId,
  name: z.string().min(1).max(120),
  restaurantId,
  restaurantName: z.string().min(1).max(120),
  orderCount: z.int().min(1),
  unitPrice: money,
});
export type PreferenceMemoryDish = z.infer<typeof preferenceMemoryDishSchema>;

export const preferenceMemoryBudgetSchema = z.strictObject({
  medianTotal: money,
  averageTotal: money,
  minTotal: money,
  maxTotal: money,
  sampleOrders: z.int().min(1),
});
export type PreferenceMemoryBudget = z.infer<typeof preferenceMemoryBudgetSchema>;

export const preferenceMemoryResponseSchema = z.strictObject({
  hasMemory: z.boolean(),
  basedOnOrders: z.int().nonnegative(),
  lastResetAt: z.iso.datetime().nullable(),
  safetyPrecedence: z.literal("hard_constraints_always_override"),
  favoriteCuisines: z.array(preferenceMemoryCuisineSchema).max(3),
  preferredSpiceLevel: z.int().min(0).max(5).nullable(),
  spiceSampleCount: z.int().nonnegative(),
  frequentRestaurants: z.array(preferenceMemoryRestaurantSchema).max(5),
  frequentDishes: z.array(preferenceMemoryDishSchema).max(5),
  typicalBudget: preferenceMemoryBudgetSchema.nullable(),
});
export type PreferenceMemoryResponse = z.infer<typeof preferenceMemoryResponseSchema>;

export const preferenceMemoryResetResponseSchema = z.strictObject({
  resetAt: z.iso.datetime(),
  cleared: z.literal(true),
  preserved: z.strictObject({
    profileSafety: z.literal(true),
    orderHistory: z.literal(true),
  }),
  memory: preferenceMemoryResponseSchema,
});
export type PreferenceMemoryResetResponse = z.infer<typeof preferenceMemoryResetResponseSchema>;

export const preferenceMemoryResetBodySchema = z.strictObject({}).default({});
