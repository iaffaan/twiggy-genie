import {
  HIGH_VALUE_THRESHOLD,
  cartResponseSchema,
  type CartItemResponse,
  type CartResponse,
  type CartWarning,
  type Profile,
} from "@twiggy/shared";
import {
  baseline,
  distance,
  estimate,
  price,
  readServiceRadiusKm,
  type Policy,
} from "../policy.js";
import {
  CartError,
  checkDishSafety,
  hasServiceableDeliveryLocation,
  isSupportedPreference,
  normalizeKnownAllergens,
  narrowDiet,
  type CartDishRow,
  type CartItemRow,
  type CartRecord,
  type CartRestaurantRow,
  type CartRestrictions,
} from "./validation.js";

function assertSafeMoney(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Monetary calculation overflow");
  }
  return value;
}

export function calculateDeliveryForCart(
  maxPrepMinutes: number | null,
  restaurant: CartRestaurantRow | null,
  profile: Profile,
  policy: Policy = baseline,
): {
  distanceKm: number | null;
  travelMinutes: number | null;
  etaMinutes: number | null;
  deliveryFee: number;
} {
  const radiusKm = policy.maxServiceRadiusKm ?? readServiceRadiusKm();
  if (!restaurant || !hasServiceableDeliveryLocation(profile, radiusKm) || !profile.address) {
    return { distanceKm: null, travelMinutes: null, etaMinutes: null, deliveryFee: 0 };
  }
  if (restaurant.city !== profile.city) {
    return { distanceKm: null, travelMinutes: null, etaMinutes: null, deliveryFee: 0 };
  }
  const km = distance(profile.address, restaurant);
  if (km > radiusKm) {
    return { distanceKm: null, travelMinutes: null, etaMinutes: null, deliveryFee: 0 };
  }
  const deliveryFee = price(0, km, policy.feePerStartedKm, 1).deliveryFee;
  if (maxPrepMinutes === null) {
    return { distanceKm: km, travelMinutes: null, etaMinutes: null, deliveryFee };
  }
  const eta = estimate(km, maxPrepMinutes, policy.speedKmh);
  return {
    distanceKm: eta.distanceKm,
    travelMinutes: eta.travelMinutes,
    etaMinutes: eta.etaMinutes,
    deliveryFee,
  };
}

export function buildCartResponse(
  cart: CartRecord,
  itemRows: CartItemRow[],
  profile: Profile,
  restaurant: CartRestaurantRow | null,
  dishesById: Map<string, CartDishRow>,
  rules: CartRestrictions,
  policy: Policy = baseline,
): CartResponse {
  const warnings: CartWarning[] = [];
  const sortedRows = [...itemRows].sort((a, b) =>
    a.dish_id < b.dish_id ? -1 : a.dish_id > b.dish_id ? 1 : 0,
  );

  const validLocation = hasServiceableDeliveryLocation(
    profile,
    policy.maxServiceRadiusKm ?? readServiceRadiusKm(),
  );
  const profileComplete = validLocation && isSupportedPreference(profile.diet);
  if (!profileComplete) {
    warnings.push({
      code: "PROFILE_INCOMPLETE",
      message: "Complete your delivery city, address and dietary preference before checkout.",
    });
  }

  let itemCount = 0;
  let subtotal = 0;
  let maxPrepMinutes: number | null = null;
  let allItemsAvailable = true;
  let allItemsEligible = true;

  const items: CartItemResponse[] = sortedRows.map((row) => {
    itemCount = assertSafeMoney(itemCount + row.quantity);
    const dish = dishesById.get(row.dish_id);
    const safety = checkDishSafety(dish, restaurant, profile, rules);
    if (!safety.eligible) allItemsEligible = false;

    if (!dish) {
      allItemsAvailable = false;
      warnings.push({
        code: "ITEM_UNAVAILABLE",
        message: "This item is no longer available for your current delivery city or menu.",
        dishId: row.dish_id,
      });
      return {
        dishId: row.dish_id,
        name: null,
        quantity: row.quantity,
        unitPrice: null,
        subtotal: null,
        vegType: null,
        jainFriendly: null,
        spiceLevel: null,
        prepMinutes: null,
        allergens: null,
        eligible: false,
        reasons: safety.reasons,
      };
    }

    const linePricing = price(dish.price, 0, 0, row.quantity);
    subtotal = assertSafeMoney(subtotal + linePricing.subtotal);
    maxPrepMinutes =
      maxPrepMinutes === null ? dish.prep_minutes : Math.max(maxPrepMinutes, dish.prep_minutes);

    for (const reason of safety.reasons) {
      if (reason === "DIET_RESTRICTED") {
        warnings.push({
          code: "ITEM_DIET_RESTRICTED",
          message: "This item no longer matches your dietary restrictions.",
          dishId: dish.id,
        });
      } else if (reason === "ALLERGEN_CONFLICT") {
        warnings.push({
          code: "ITEM_ALLERGEN_CONFLICT",
          message: "This item contains an allergen excluded by your restrictions.",
          dishId: dish.id,
        });
      } else if (reason === "RESTAURANT_CLOSED") {
        warnings.push({
          code: "ITEM_RESTAURANT_CLOSED",
          message: "This restaurant is currently closed.",
          dishId: dish.id,
        });
      } else if (reason === "LOCATION_UNAVAILABLE") {
        warnings.push({
          code: "ITEM_LOCATION_UNAVAILABLE",
          message: "This item is outside your current delivery city or location.",
          dishId: dish.id,
        });
      } else if (reason === "ITEM_UNAVAILABLE") {
        allItemsAvailable = false;
        warnings.push({
          code: "ITEM_UNAVAILABLE",
          message: "This item has unavailable safety metadata.",
          dishId: dish.id,
        });
      }
    }

    return {
      dishId: dish.id,
      name: dish.name,
      quantity: row.quantity,
      unitPrice: dish.price,
      subtotal: linePricing.subtotal,
      vegType: dish.veg_type,
      jainFriendly: dish.jain_friendly,
      spiceLevel: dish.spice_level,
      prepMinutes: dish.prep_minutes,
      allergens: normalizeKnownAllergens(dish.allergens),
      eligible: safety.eligible,
      reasons: safety.reasons,
    };
  });

  const isEmpty = items.length === 0;
  const delivery = isEmpty
    ? { distanceKm: null, travelMinutes: null, etaMinutes: null, deliveryFee: 0 }
    : calculateDeliveryForCart(maxPrepMinutes, restaurant, profile, policy);

  const deliveryFee = isEmpty ? 0 : delivery.deliveryFee;
  const total = isEmpty ? 0 : assertSafeMoney(subtotal + deliveryFee);
  const defaultBudget = profile.budget;
  const explicitBudget = rules.explicitBudget;

  const exceedsDefaultBudget = !isEmpty && defaultBudget !== null && total > defaultBudget;
  const exceedsExplicitBudget = !isEmpty && explicitBudget !== null && total > explicitBudget;
  const requiresHighValueApproval = !isEmpty && total > HIGH_VALUE_THRESHOLD;

  if (exceedsDefaultBudget) {
    warnings.push({
      code: "DEFAULT_BUDGET_EXCEEDED",
      message: `Cart total of ₹${total} exceeds your default budget preference of ₹${defaultBudget}.`,
    });
  }
  if (exceedsExplicitBudget) {
    warnings.push({
      code: "EXPLICIT_BUDGET_EXCEEDED",
      message: `Cart total of ₹${total} exceeds your explicit order budget of ₹${explicitBudget}.`,
    });
  }
  if (requiresHighValueApproval) {
    warnings.push({
      code: "HIGH_VALUE_APPROVAL_REQUIRED",
      message: `Cart total of ₹${total} exceeds ₹${HIGH_VALUE_THRESHOLD} and requires additional confirmation before ordering.`,
    });
  }

  const checkoutEligible =
    !isEmpty &&
    profileComplete &&
    restaurant !== null &&
    restaurant.is_open &&
    restaurant.city === profile.city &&
    allItemsAvailable &&
    allItemsEligible &&
    !exceedsExplicitBudget;

  return cartResponseSchema.parse({
    id: cart.id,
    version: cart.version,
    restaurant:
      isEmpty || !cart.restaurant_id
        ? null
        : {
            id: cart.restaurant_id,
            name: restaurant?.name ?? null,
            isOpen: restaurant?.is_open ?? null,
            openHours: restaurant?.open_hours ?? null,
          },
    items,
    itemCount,
    distinctItemCount: items.length,
    subtotal,
    deliveryFee,
    total,
    distanceKm: delivery.distanceKm,
    travelMinutes: delivery.travelMinutes,
    etaMinutes: delivery.etaMinutes,
    defaultBudget,
    explicitBudget,
    extraAllergens: rules.extraAllergens,
    extraDiet: rules.extraDiet,
    effectiveDiet: narrowDiet(profile.diet, rules.extraDiet),
    excludedAllergens: normalizeKnownAllergens([...rules.excluded]),
    exceedsDefaultBudget,
    exceedsExplicitBudget,
    requiresHighValueApproval,
    checkoutEligible,
    warnings,
  });
}

export function assertProposedBudget(total: number, explicitBudget: number | null): void {
  if (explicitBudget !== null && total > explicitBudget) {
    throw new CartError(
      422,
      "EXPLICIT_BUDGET_EXCEEDED",
      `Proposed cart total of ₹${total} exceeds the explicit order budget of ₹${explicitBudget}.`,
      { proposedTotal: total, explicitBudget },
    );
  }
}

export function assertProposedCart(value: CartResponse, explicitBudget: number | null) {
  const reason = value.items.find((i) => !i.eligible)?.reasons[0];
  if (reason)
    throw new CartError(
      422,
      reason === "ITEM_UNAVAILABLE" ? "DISH_UNAVAILABLE" : reason,
      "Review unavailable or restricted items in your cart.",
    );
  assertProposedBudget(value.total, explicitBudget);
}
