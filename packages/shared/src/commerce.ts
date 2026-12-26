import { z } from "zod";
import { allergy, allergens, cities, preferences } from "./identity.js";

const money = z.int().nonnegative();
const rating = z.number().min(0).max(5);
const spice = z.int().min(0).max(5);
const city = z.enum(cities);
const text = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .transform((v) => v.replace(/\s+/g, " "));
export const restaurantId = z
  .string()
  .toUpperCase()
  .regex(/^R\d{3}$/);
export const dishId = z
  .string()
  .toUpperCase()
  .regex(/^D\d{4}$/);
const numeric = z
  .union([
    z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .transform(Number),
    z.number(),
  ])
  .pipe(z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER));
const whole = numeric.pipe(money);
const bool = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);
export const sortSchema = z.enum([
  "relevance",
  "price_asc",
  "price_desc",
  "rating_desc",
  "distance_asc",
  "eta_asc",
]);
export const exclusionsSchema = z
  .union([
    z
      .string()
      .max(512)
      .transform((v) => v.split(",")),
    z.array(z.string()),
  ])
  .pipe(z.array(allergy).max(32));
const filters = z
  .strictObject({
    q: text.optional(),
    restaurantId: restaurantId.optional(),
    restaurantName: text.optional(),
    dishId: dishId.optional(),
    cuisine: text.optional(),
    city: text
      .transform((v) => cities.find((c) => c.toLowerCase() === v.toLowerCase()))
      .pipe(city)
      .optional(),
    minRating: numeric.pipe(rating).optional(),
    minRestaurantRating: numeric.pipe(rating).optional(),
    minDishRating: numeric.pipe(rating).optional(),
    minPrice: whole.optional(),
    maxPrice: whole.optional(),
    maxTotal: whole.optional(),
    minSpice: whole.pipe(spice).optional(),
    maxSpice: whole.pipe(spice).optional(),
    maxEta: whole.optional(),
    maxDistance: numeric.optional(),
    diet: z.enum(preferences).optional(),
    vegType: z.enum(["veg", "egg", "nonveg"]).optional(),
    jainFriendly: bool.optional(),
    excludeAllergens: exclusionsSchema.optional(),
    openOnly: bool.optional(),
    sort: sortSchema.default("relevance"),
    page: whole.pipe(z.int().min(1).max(1000000)).default(1),
    limit: whole.pipe(z.int().min(1).max(50)).default(20),
  })
  .refine(
    (v) => (v.minSpice ?? 0) <= (v.maxSpice ?? 5) && (v.minPrice ?? 0) <= (v.maxPrice ?? Infinity),
  );
export const restaurantSearchSchema = filters;
export const discoverySchema = filters.safeExtend({ dishName: text.optional() });
export const dishSearchSchema = filters;
export const menuSchema = filters;
export type Search = z.infer<typeof filters>;
export const pricingSchema = z.strictObject({
  subtotal: money,
  deliveryFee: money,
  estimatedTotal: money,
});
export const deliverySchema = z.strictObject({
  distanceKm: z.number().nonnegative(),
  travelMinutes: money,
  etaMinutes: money,
});
export const eligibilitySchema = z.strictObject({
  eligible: z.boolean(),
  reasons: z.array(
    z.enum([
      "DIET_RESTRICTED",
      "ALLERGEN_CONFLICT",
      "RESTAURANT_CLOSED",
      "LOCATION_UNAVAILABLE",
      "BUDGET_EXCEEDED",
      "ETA_EXCEEDED",
      "SPICE_RESTRICTED",
      "PRICE_RESTRICTED",
    ]),
  ),
});
export type Eligibility = z.infer<typeof eligibilitySchema>;
const source = { city, cuisine: z.string(), isOpen: z.boolean(), openHours: z.string() };
export const dishSchema = z.strictObject({
  ...source,
  ...deliverySchema.shape,
  ...pricingSchema.shape,
  id: dishId,
  name: z.string(),
  restaurantId,
  restaurantName: z.string(),
  restaurantRating: rating,
  price: money,
  vegType: z.enum(["veg", "egg", "nonveg"]),
  jainFriendly: z.boolean(),
  allergens: z.array(z.enum(allergens)),
  spiceLevel: spice,
  prepMinutes: money,
  rating,
  orderable: z.boolean(),
});
export type DishResult = z.infer<typeof dishSchema>;
const restaurantBase = z.strictObject({ ...source, id: restaurantId, name: z.string(), rating });
export const restaurantSchema = restaurantBase.extend({
  ...deliverySchema.shape,
  deliveryFee: money,
  cheapestPrice: money,
  cheapestTotal: money,
  matchingDishes: money,
  orderable: z.boolean(),
});
export type RestaurantResult = z.infer<typeof restaurantSchema>;
export const paginationSchema = z.strictObject({
  page: z.int().positive(),
  limit: z.int().min(1).max(50),
  total: money,
  totalPages: money,
  hasNextPage: z.boolean(),
});
export const restaurantsSchema = z.strictObject({
  items: z.array(restaurantSchema),
  pagination: paginationSchema,
});
export const filterDiagnosticsSchema = z.strictObject({
  existedInCity: z.boolean(),
  filteredDishCount: money,
  blockedBy: z.record(z.string(), money),
});
export type FilterDiagnostics = z.infer<typeof filterDiagnosticsSchema>;
export const discoveryResponseSchema = restaurantsSchema.extend({
  items: z.array(
    restaurantSchema.extend({
      representative: dishSchema.pick({
        id: true,
        name: true,
        price: true,
        estimatedTotal: true,
        etaMinutes: true,
        vegType: true,
        jainFriendly: true,
        allergens: true,
        spiceLevel: true,
        rating: true,
      }),
    }),
  ),
  filterDiagnostics: filterDiagnosticsSchema.optional(),
});
export const dishesSchema = z.strictObject({
  items: z.array(dishSchema),
  pagination: paginationSchema,
});
export const menuResponseSchema = dishesSchema.extend({ restaurant: restaurantBase });
export const cuisinesSchema = z.strictObject({
  items: z.array(z.string()),
  pagination: paginationSchema,
});
