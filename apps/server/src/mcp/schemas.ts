import { z } from "zod";
import {
  allergens,
  cartBudgetSchema,
  cartQuantitySchema,
  cartResponseSchema,
  cartVersionSchema,
  cartRestaurantSchema,
  cartWarningSchema,
  cities,
  dishId,
  dishSchema,
  discoveryResponseSchema,
  idempotencyKeySchema,
  menuResponseSchema,
  orderIdSchema,
  orderStatusSchema,
  orderTransitionSourceSchema,
  placementInput,
  previewResponse,
  receiptSchema,
  preferences,
  restaurantId,
  sortSchema,
} from "@twiggy/shared";

// MCP takes native JSON types. REST also accepts query strings and comma-separated lists.
const label = z.string().trim().min(1).max(100);
const money = z.int().nonnegative();
const exclusions = z
  .array(z.string().trim().min(1).max(48))
  .max(32)
  .describe(
    "Additional listed allergens to exclude: " +
      allergens.join(", ") +
      ". Common aliases such as milk and groundnuts are accepted.",
  );
const diet = z
  .enum(preferences)
  .describe("Narrow the saved diet. Use veg for vegetarian or jain for Jain vegetarian.");
const vegType = z
  .enum(["veg", "egg", "nonveg"])
  .describe(
    "Filter to exact dish type (veg, egg, or nonveg). Use vegType:'nonveg' when the user explicitly requests non-veg/chicken/mutton/fish/meat dishes so veg and jain dishes are excluded.",
  );
const filters = {
  restaurantName: label,
  dishId,
  cuisine: label,
  city: z
    .enum(cities)
    .describe(
      "Optional. Omit this field unless the user explicitly names a city in their message. The server automatically uses the user's saved delivery city when omitted. Do not guess or infer a city.",
    ),
  minRestaurantRating: dishSchema.shape.rating,
  minDishRating: dishSchema.shape.rating,
  minPrice: money,
  maxPrice: money.describe("Maximum dish price in INR before delivery."),
  maxTotal: money.describe(
    "Maximum INR for one serving including delivery. Defaults to the profile budget.",
  ),
  minSpice: dishSchema.shape.spiceLevel,
  maxSpice: dishSchema.shape.spiceLevel,
  maxEta: money.describe("Maximum estimated delivery minutes including preparation."),
  maxDistance: z.number().nonnegative().describe("Maximum distance in km."),
  diet,
  vegType,
  jainFriendly: z.boolean(),
  excludeAllergens: exclusions,
  sort: sortSchema,
  page: z.int().min(1).max(1000000),
  limit: z.int().min(1).max(50),
};
const strict = { error: "Invalid or unexpected tool arguments." };
export const searchInput = z
  .strictObject(
    {
      ...filters,
      restaurantId,
      q: label.describe("Restaurant name, cuisine, restaurant ID, dish name, or dish ID."),
      dishName: label.describe("Dish name substring."),
      minRating: dishSchema.shape.rating.describe("Minimum restaurant rating."),
      openOnly: z
        .boolean()
        .describe("Defaults to true. False includes closed restaurants for information only."),
    },
    strict,
  )
  .partial();
export const menuInput = z
  .strictObject(
    {
      ...filters,
      q: label.describe("Dish name or ID."),
      minRating: dishSchema.shape.rating.describe("Minimum dish rating."),
      openOnly: z.boolean().describe("Defaults to false. Set true to require an open restaurant."),
    },
    strict,
  )
  .partial()
  .extend({ restaurantId });
export const viewInput = z.strictObject({}, strict);
export const previewInput = z.strictObject(
  { expectedVersion: cartVersionSchema.optional() },
  strict,
);
export const placeInput = z.strictObject(
  {
    confirmationId: placementInput.shape.confirmationId.describe(
      "Required confirmation token from the latest approved preview_order result (also included in preview_order content[0].text for tool-chaining clients). Pass only to place_order after explicit user consent; never repeat in user-facing replies or logs.",
    ),
    idempotencyKey: idempotencyKeySchema
      .optional()
      .describe("One key per intended purchase. Retry the exact request if the response is lost."),
  },
  strict,
);
export const editInput = z
  .strictObject(
    {
      action: z.enum(["add", "set", "remove", "replace", "clear"]).describe("Defaults to add."),
      dishId: dishId.describe("Required except for clear. For replace, the original item."),
      replacementDishId: dishId.describe("Required only for replace."),
      quantity: cartQuantitySchema.describe(
        "Add defaults to one. Set requires an absolute quantity. Replace defaults to the entire line.",
      ),
      diet,
      excludeAllergens: exclusions,
      maxTotal: cartBudgetSchema.describe(
        "Hard cart cap including delivery in INR. Persists and can only decrease.",
      ),
      expectedVersion: cartVersionSchema,
      idempotencyKey: idempotencyKeySchema.describe(
        "Unique per intended edit. Reuse unchanged on retry.",
      ),
    },
    strict,
  )
  .partial()
  .refine(
    ({ action = "add", dishId, replacementDishId, quantity, diet, excludeAllergens, maxTotal }) => {
      if ((action !== "clear") !== (dishId !== undefined)) return false;
      if ((action === "replace") !== (replacementDishId !== undefined)) return false;
      if (action === "add" || action === "replace") return true;
      return (
        (action === "set") === (quantity !== undefined) &&
        diet === undefined &&
        excludeAllergens === undefined &&
        maxTotal === undefined
      );
    },
    "Check required fields. Only add and replace accept restrictions. Set requires quantity. Remove and clear take no quantity.",
  );

export type Edit = z.infer<typeof editInput>;

const applied = z.strictObject({
  categories: z.array(dishSchema.shape.vegType),
  jain: z.boolean(),
  excludeAllergens: z.array(z.enum(allergens)),
  maxTotal: money,
  openOnly: z.boolean(),
});
export const searchOutput = discoveryResponseSchema.extend({
  items: z.array(discoveryResponseSchema.shape.items.element.omit({ openHours: true })),
  applied,
});
export const menuOutput = menuResponseSchema.extend({
  restaurant: menuResponseSchema.shape.restaurant.omit({ openHours: true }),
  items: z.array(
    dishSchema.omit({
      openHours: true,
      restaurantName: true,
      restaurantRating: true,
      city: true,
      cuisine: true,
    }),
  ),
  applied,
});
export const cartOutput = cartResponseSchema.omit({ id: true }).extend({
  restaurant: cartRestaurantSchema.omit({ openHours: true }).nullable(),
  warnings: z.array(cartWarningSchema.omit({ message: true })),
  checkoutEligible: z
    .boolean()
    .describe("Eligible to request a checkout preview only. Never purchase authorization."),
});

const orderSummary = {
  currency: z.literal("INR"),
  delivery: previewResponse.shape.delivery.omit({ label: true }),
  items: z
    .array(
      previewResponse.shape.items.element.pick({
        dishId: true,
        name: true,
        quantity: true,
        unitPrice: true,
        subtotal: true,
      }),
    )
    .min(1),
};
export const previewOutput = previewResponse.extend({
  ...orderSummary,
  warnings: cartOutput.shape.warnings,
  confirmationInstructions: z.string().min(1),
});
export const placeOutput = receiptSchema.extend(orderSummary);

const safeCancelReason = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((v) =>
    Array.from(v).every((c) => {
      const code = c.charCodeAt(0);
      return code >= 32 && code !== 127;
    }),
  )
  .describe("Optional customer-supplied cancellation reason. Treated as untrusted data.");

export const trackInput = z.strictObject(
  {
    orderId: orderIdSchema.describe("Public UUID returned by place_order."),
  },
  strict,
);
export const cancelInput = z.strictObject(
  {
    orderId: orderIdSchema.describe("Public UUID of the exact order the user asked to cancel."),
    reason: safeCancelReason.optional(),
    idempotencyKey: idempotencyKeySchema
      .optional()
      .describe(
        "Optional unique key per intended cancellation. Reuse unchanged to recover a lost response.",
      ),
  },
  strict,
);

const trackingWarningCode = z.enum([
  "SIMULATED_LIFECYCLE",
  "ORIGINAL_ESTIMATE_ONLY",
  "SIMULATOR_UNSCHEDULED",
]);
export const trackOutput = z.strictObject({
  orderId: orderIdSchema,
  status: orderStatusSchema,
  restaurant: previewResponse.shape.restaurant,
  ...orderSummary,
  subtotal: money,
  deliveryFee: money,
  total: money,
  etaMinutes: money,
  simulationAccelerated: z.boolean(),
  simulatorScheduled: z.boolean(),
  timestamps: z.strictObject({
    placedAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    acceptedAt: z.iso.datetime().optional(),
    preparingAt: z.iso.datetime().optional(),
    outForDeliveryAt: z.iso.datetime().optional(),
    deliveredAt: z.iso.datetime().optional(),
    cancelledAt: z.iso.datetime().optional(),
  }),
  timeline: z
    .array(
      z.strictObject({
        eventId: z.uuid(),
        sequence: z.int().min(1).max(5),
        previousStatus: orderStatusSchema.optional(),
        status: orderStatusSchema,
        timestamp: z.iso.datetime(),
        source: orderTransitionSourceSchema,
        reason: z.string().min(1).max(300).optional(),
      }),
    )
    .min(1),
  cancellationEligible: z.boolean(),
  cancellationReason: z.string().min(1).max(300).optional(),
  warnings: z.array(z.strictObject({ code: trackingWarningCode })),
});

export const cancelOutput = z.strictObject({
  orderId: orderIdSchema,
  previousStatus: z.enum(["PLACED", "ACCEPTED"]),
  status: z.literal("CANCELLED"),
  cancelledAt: z.iso.datetime(),
  cancellationReason: z.string().min(1).max(300).optional(),
  simulated: z.literal(true),
  message: z.string().min(1),
});
