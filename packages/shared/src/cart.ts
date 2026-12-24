import { z } from "zod";
import { dishId, exclusionsSchema, restaurantId } from "./commerce.js";
import { allergens, preferences } from "./identity.js";

export const MAX_CART_ITEM_QUANTITY = 50;
export const HIGH_VALUE_THRESHOLD = 2000;

export const cartQuantitySchema = z.int().min(1).max(MAX_CART_ITEM_QUANTITY);
export const cartVersionSchema = z.int().nonnegative().max(2147483647);
export const cartBudgetSchema = z.int().min(1).max(1000000);
const cartExclusionsSchema = exclusionsSchema.transform((values) => [...new Set(values)]);

export const addCartItemSchema = z.strictObject({
  dishId,
  quantity: cartQuantitySchema.default(1),
  expectedVersion: cartVersionSchema.optional(),
  maxTotal: cartBudgetSchema.optional(),
  excludeAllergens: cartExclusionsSchema.optional(),
  diet: z.enum(preferences).optional(),
});

export const setCartItemQuantitySchema = z.strictObject({
  quantity: cartQuantitySchema,
  expectedVersion: cartVersionSchema.optional(),
});

export const replaceCartItemSchema = z.strictObject({
  replacementDishId: dishId,
  quantity: cartQuantitySchema.optional(),
  expectedVersion: cartVersionSchema.optional(),
  maxTotal: cartBudgetSchema.optional(),
  excludeAllergens: cartExclusionsSchema.optional(),
  diet: z.enum(preferences).optional(),
});

export const cartVersionOnlySchema = z.strictObject({
  expectedVersion: cartVersionSchema.optional(),
});

export const cartDishIdParamSchema = z.strictObject({
  dishId,
});

export const cartItemReasonSchema = z.enum([
  "DIET_RESTRICTED",
  "ALLERGEN_CONFLICT",
  "RESTAURANT_CLOSED",
  "LOCATION_UNAVAILABLE",
  "ITEM_UNAVAILABLE",
]);

export const cartWarningCodeSchema = z.enum([
  "DEFAULT_BUDGET_EXCEEDED",
  "EXPLICIT_BUDGET_EXCEEDED",
  "HIGH_VALUE_APPROVAL_REQUIRED",
  "ITEM_UNAVAILABLE",
  "ITEM_DIET_RESTRICTED",
  "ITEM_ALLERGEN_CONFLICT",
  "ITEM_RESTAURANT_CLOSED",
  "ITEM_LOCATION_UNAVAILABLE",
  "PROFILE_INCOMPLETE",
]);

export const cartWarningSchema = z.strictObject({
  code: cartWarningCodeSchema,
  message: z.string().min(1),
  dishId: dishId.optional(),
});

export const cartRestaurantSchema = z.strictObject({
  id: restaurantId,
  name: z.string().nullable(),
  isOpen: z.boolean().nullable(),
  openHours: z.string().nullable(),
});

export const cartItemResponseSchema = z.strictObject({
  dishId,
  name: z.string().nullable(),
  quantity: cartQuantitySchema,
  unitPrice: z.int().nonnegative().nullable(),
  subtotal: z.int().nonnegative().nullable(),
  vegType: z.enum(["veg", "egg", "nonveg"]).nullable(),
  jainFriendly: z.boolean().nullable(),
  spiceLevel: z.int().min(0).max(5).nullable(),
  prepMinutes: z.int().nonnegative().nullable(),
  allergens: z.array(z.enum(allergens)).nullable(),
  eligible: z.boolean(),
  reasons: z.array(cartItemReasonSchema),
});

export const cartResponseSchema = z.strictObject({
  id: z.uuid(),
  version: cartVersionSchema,
  restaurant: cartRestaurantSchema.nullable(),
  items: z.array(cartItemResponseSchema),
  itemCount: z.int().nonnegative(),
  distinctItemCount: z.int().nonnegative(),
  subtotal: z.int().nonnegative(),
  deliveryFee: z.int().nonnegative(),
  total: z.int().nonnegative(),
  distanceKm: z.number().nonnegative().nullable(),
  travelMinutes: z.int().nonnegative().nullable(),
  etaMinutes: z.int().nonnegative().nullable(),
  defaultBudget: cartBudgetSchema.nullable(),
  explicitBudget: cartBudgetSchema.nullable(),
  extraAllergens: z.array(z.enum(allergens)),
  extraDiet: z.enum(preferences).nullable(),
  // Older durable responses predate this transaction-local snapshot.
  effectiveDiet: z.enum(preferences).nullable().optional(),
  excludedAllergens: z.array(z.enum(allergens)).optional(),
  exceedsDefaultBudget: z.boolean(),
  exceedsExplicitBudget: z.boolean(),
  requiresHighValueApproval: z.boolean(),
  checkoutEligible: z.boolean(),
  warnings: z.array(cartWarningSchema),
});

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type SetCartItemQuantityInput = z.infer<typeof setCartItemQuantitySchema>;
export type ReplaceCartItemInput = z.infer<typeof replaceCartItemSchema>;
export type CartVersionOnlyInput = z.infer<typeof cartVersionOnlySchema>;
export type CartItemReason = z.infer<typeof cartItemReasonSchema>;
export type CartWarningCode = z.infer<typeof cartWarningCodeSchema>;
export type CartWarning = z.infer<typeof cartWarningSchema>;
export type CartRestaurant = z.infer<typeof cartRestaurantSchema>;
export type CartItemResponse = z.infer<typeof cartItemResponseSchema>;
export type CartResponse = z.infer<typeof cartResponseSchema>;
