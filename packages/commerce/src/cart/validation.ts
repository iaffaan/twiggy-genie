import {
  MAX_CART_ITEM_QUANTITY,
  allergens as knownAllergens,
  allergy,
  isServiceableCityLocation,
  isValidCoordinates,
  preferences,
  type CartItemReason,
  type Preference,
  type Profile,
} from "@twiggy/shared";
import { compatible, readServiceRadiusKm } from "../policy.js";

export type Allergen = (typeof knownAllergens)[number];
const knownAllergenSet = new Set<string>(knownAllergens);
const preferenceSet = new Set<string>(preferences);
const dietStrictness: readonly Preference[] = ["jain", "veg", "eggetarian", "nonveg"];

export type CartDishRow = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
};

export type CartRestaurantRow = {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  is_open: boolean;
  open_hours: string;
};

export type CartItemRow = {
  id: string;
  cart_id: string;
  dish_id: string;
  quantity: number;
};

export type CartRecord = {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  version: number;
  explicit_budget: number | null;
  extra_allergens: string[];
  extra_diet: Preference | null;
};

export type CartRestrictions = {
  categories: readonly ("veg" | "egg" | "nonveg")[];
  jain: boolean;
  excluded: Set<string>;
  explicitBudget: number | null;
  extraAllergens: Allergen[];
  extraDiet: Preference | null;
};

export class CartError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 422,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "CartError";
  }
}

export function isSupportedPreference(value: unknown): value is Preference {
  return typeof value === "string" && preferenceSet.has(value);
}

export function narrowDiet(
  a: Preference | null | undefined,
  b: Preference | null | undefined,
): Preference | null {
  if (!a && !b) return null;
  if (!a) return b ?? null;
  if (!b) return a;
  return dietStrictness.indexOf(a) <= dietStrictness.indexOf(b) ? a : b;
}

export function normalizeAllergenSafe(raw: string): Allergen | null {
  const parsed = allergy.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function normalizeKnownAllergens(values: readonly string[]): Allergen[] {
  const out = new Set<Allergen>();
  for (const raw of values) {
    const normalized = normalizeAllergenSafe(raw);
    if (normalized) out.add(normalized);
  }
  return [...out].sort();
}

export function hasValidDeliveryLocation(profile: Profile): boolean {
  return Boolean(
    profile.city &&
    profile.address &&
    profile.address.city === profile.city &&
    isValidCoordinates(profile.address),
  );
}

export function hasServiceableDeliveryLocation(
  profile: Profile,
  maxRadiusKm = readServiceRadiusKm(),
): boolean {
  return (
    hasValidDeliveryLocation(profile) &&
    isServiceableCityLocation(profile.city, profile.address, maxRadiusKm)
  );
}

export function validateProfileForCartMutation(profile: Profile) {
  if (!profile.city || !profile.address) {
    throw new CartError(
      422,
      "PROFILE_INCOMPLETE",
      "Set your delivery city, address and dietary preference before adding items.",
    );
  }
  if (!hasValidDeliveryLocation(profile)) {
    throw new CartError(
      422,
      "LOCATION_UNAVAILABLE",
      "Select a valid delivery address matching your city.",
    );
  }
  if (!hasServiceableDeliveryLocation(profile)) {
    throw new CartError(
      422,
      "DELIVERY_LOCATION_UNSERVICEABLE",
      "Your saved delivery coordinates are outside the supported city service area.",
    );
  }
  if (!isSupportedPreference(profile.diet)) {
    throw new CartError(
      422,
      "PROFILE_INCOMPLETE",
      "Set a supported dietary preference before adding items.",
    );
  }
}

export function effectiveCartRestrictions(
  profile: Profile,
  cart: Pick<CartRecord, "explicit_budget" | "extra_allergens" | "extra_diet">,
  request?: { maxTotal?: number; excludeAllergens?: Allergen[]; diet?: Preference },
): CartRestrictions {
  const extraAllergens = normalizeKnownAllergens([
    ...cart.extra_allergens,
    ...(request?.excludeAllergens ?? []),
  ]);
  const profileAllergens = normalizeKnownAllergens(profile.allergens);
  const excluded = new Set<string>([...profileAllergens, ...extraAllergens]);
  // If any raw allergen string in profile or cart wasn't normalized, preserve it verbatim so we never drop a restriction.
  for (const raw of [...profile.allergens, ...cart.extra_allergens]) {
    const key = raw
      .toLowerCase()
      .trim()
      .replace(/[\s-]+/g, "_");
    if (key) excluded.add(key);
  }

  const extraDiet = narrowDiet(cart.extra_diet, request?.diet);
  const effectiveDiet = isSupportedPreference(profile.diet)
    ? (narrowDiet(profile.diet, extraDiet) ?? profile.diet)
    : extraDiet;
  const jain = effectiveDiet === "jain";
  const categories = (["veg", "egg", "nonveg"] as const).filter((veg_type) => {
    if (!effectiveDiet) return false;
    return compatible(effectiveDiet, { veg_type, jain_friendly: true });
  });

  let explicitBudget = cart.explicit_budget;
  if (request?.maxTotal !== undefined) {
    explicitBudget =
      explicitBudget === null ? request.maxTotal : Math.min(explicitBudget, request.maxTotal);
  }

  return {
    categories,
    jain,
    excluded,
    explicitBudget,
    extraAllergens,
    extraDiet,
  };
}

export function checkDishSafety(
  dish: CartDishRow | undefined,
  restaurant: CartRestaurantRow | null | undefined,
  profile: Profile,
  rules: CartRestrictions,
): { eligible: boolean; reasons: CartItemReason[] } {
  if (!dish || !restaurant || dish.restaurant_id !== restaurant.id) {
    return { eligible: false, reasons: ["ITEM_UNAVAILABLE"] };
  }
  const reasons: CartItemReason[] = [];
  if (!hasServiceableDeliveryLocation(profile) || restaurant.city !== profile.city) {
    reasons.push("LOCATION_UNAVAILABLE");
  }
  if (!restaurant.is_open) {
    reasons.push("RESTAURANT_CLOSED");
  }
  if (
    !isSupportedPreference(profile.diet) ||
    !rules.categories.includes(dish.veg_type) ||
    (rules.jain && !dish.jain_friendly)
  ) {
    reasons.push("DIET_RESTRICTED");
  }
  const hasUnknownMetadata =
    [...rules.excluded].some((raw) => !normalizeAllergenSafe(raw)) ||
    !Array.isArray(dish.allergens) ||
    !Number.isSafeInteger(dish.price) ||
    dish.price < 0 ||
    !Number.isSafeInteger(dish.prep_minutes) ||
    dish.prep_minutes < 0;
  if (hasUnknownMetadata) {
    reasons.push("ITEM_UNAVAILABLE");
  } else {
    const conflicts = dish.allergens.some((raw) => {
      const normalized = normalizeAllergenSafe(raw);
      if (normalized && rules.excluded.has(normalized)) return true;
      const fallbackKey = raw
        .toLowerCase()
        .trim()
        .replace(/[\s-]+/g, "_");
      if (rules.excluded.has(fallbackKey)) return true;
      // Unknown dish allergen metadata cannot be proven safe when restrictions exist.
      if (!knownAllergenSet.has(normalized ?? raw) && rules.excluded.size > 0) return true;
      return false;
    });
    if (conflicts) {
      reasons.push("ALLERGEN_CONFLICT");
    }
  }
  return { eligible: reasons.length === 0, reasons };
}

export function assertDishEligibleForCart(
  dish: CartDishRow | undefined,
  restaurant: CartRestaurantRow | null | undefined,
  profile: Profile,
  rules: CartRestrictions,
): { dish: CartDishRow; restaurant: CartRestaurantRow } {
  if (!dish) {
    throw new CartError(404, "DISH_NOT_FOUND", "Dish was not found or is not available.");
  }
  if (!restaurant) {
    throw new CartError(
      422,
      "CART_ITEM_UNAVAILABLE",
      "The restaurant for this dish is not available.",
    );
  }
  const check = checkDishSafety(dish, restaurant, profile, rules);
  if (check.eligible) return { dish, restaurant };

  if (check.reasons.includes("LOCATION_UNAVAILABLE")) {
    throw new CartError(
      422,
      "LOCATION_UNAVAILABLE",
      "This dish is not available for your delivery location.",
    );
  }
  if (check.reasons.includes("RESTAURANT_CLOSED")) {
    throw new CartError(
      422,
      "RESTAURANT_CLOSED",
      "This restaurant is currently closed and cannot accept items.",
      { restaurantId: restaurant.id },
    );
  }
  if (check.reasons.includes("ITEM_UNAVAILABLE")) {
    throw new CartError(
      422,
      "CART_ITEM_UNAVAILABLE",
      "This dish has incomplete or unavailable safety metadata.",
      { dishId: dish.id },
    );
  }
  if (check.reasons.includes("DIET_RESTRICTED")) {
    throw new CartError(422, "DIET_RESTRICTED", "This dish violates your dietary restrictions.", {
      dishId: dish.id,
      vegType: dish.veg_type,
      jainFriendly: dish.jain_friendly,
    });
  }
  const conflicting = dish.allergens
    .map((a) => normalizeAllergenSafe(a) ?? a)
    .filter((a) => rules.excluded.has(a));
  throw new CartError(
    422,
    "ALLERGEN_CONFLICT",
    "This dish contains an allergen excluded by your restrictions.",
    { dishId: dish.id, allergens: [...new Set(conflicting)] },
  );
}

export function validatePositiveQuantity(quantity: number): number {
  if (
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_CART_ITEM_QUANTITY
  ) {
    throw new CartError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be a whole number between 1 and ${MAX_CART_ITEM_QUANTITY}.`,
    );
  }
  return quantity;
}

export function validateAddedQuantity(existing: number, addition: number): number {
  const safeAdd = validatePositiveQuantity(addition);
  const next = existing + safeAdd;
  if (!Number.isSafeInteger(next) || next < 1 || next > MAX_CART_ITEM_QUANTITY) {
    throw new CartError(
      400,
      "INVALID_QUANTITY",
      `Total quantity for a dish cannot exceed ${MAX_CART_ITEM_QUANTITY}.`,
      {
        existingQuantity: existing,
        requestedAddition: safeAdd,
        maxQuantity: MAX_CART_ITEM_QUANTITY,
      },
    );
  }
  return next;
}
