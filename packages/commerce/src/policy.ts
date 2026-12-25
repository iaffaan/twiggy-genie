import {
  DEFAULT_CITY_SERVICE_RADIUS_KM,
  haversineDistanceKm,
  type Eligibility,
  type Profile,
  type Search,
} from "@twiggy/shared";
export type Point = { lat: number; lng: number };
export type Policy = { speedKmh: number; feePerStartedKm: number; maxServiceRadiusKm?: number };
export const baseline: Readonly<Policy> = {
  speedKmh: 20,
  feePerStartedKm: 0,
  maxServiceRadiusKm: DEFAULT_CITY_SERVICE_RADIUS_KM,
};
export function readServiceRadiusKm(env: Record<string, string | undefined> = process.env): number {
  const raw = env.MAX_SERVICE_RADIUS_KM;
  if (raw === undefined || raw === "") return DEFAULT_CITY_SERVICE_RADIUS_KM;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 200) {
    throw new Error("Invalid MAX_SERVICE_RADIUS_KM configuration (expected 1..200)");
  }
  return n;
}
export function distance(a: Point, b: Point) {
  return haversineDistanceKm(a, b);
}
function unit(x: number) {
  if (!Number.isSafeInteger(x) || x < 0) throw new RangeError("Expected nonnegative integer");
  return x;
}
function travel(km: number, speed: number) {
  if (!Number.isFinite(km) || km < 0 || !Number.isFinite(speed) || speed <= 0)
    throw new RangeError("Invalid delivery settings");
  return unit(Math.ceil((km / speed) * 60));
}
export function estimate(km: number, prepMinutes: number, speed = baseline.speedKmh) {
  const travelMinutes = travel(km, speed);
  return { distanceKm: km, travelMinutes, etaMinutes: unit(unit(prepMinutes) + travelMinutes) };
}
export function price(amount: number, km: number, rate = 0, quantity = 1) {
  if (quantity < 1 || !Number.isFinite(km) || km < 0) throw new RangeError("Invalid price inputs");
  const subtotal = unit(unit(amount) * unit(quantity));
  const deliveryFee = unit(Math.ceil(km) * unit(rate));
  return { subtotal, deliveryFee, estimatedTotal: unit(subtotal + deliveryFee) };
}
export type Item = {
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
  price: number;
  spice_level: number;
  prep_minutes: number;
};
export function compatible(diet: Profile["diet"], dish: Pick<Item, "veg_type" | "jain_friendly">) {
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
    case "eggetarian":
      return dish.veg_type !== "nonveg";
    case "nonveg":
      return true;
    default:
      return false;
  }
}
export function restrictions(profile: Profile, q: Search) {
  const jain = profile.diet === "jain" || q.diet === "jain" || q.jainFriendly === true;
  const categories = (["veg", "egg", "nonveg"] as const).filter((veg_type) => {
    const item = { veg_type, jain_friendly: true };
    return (
      compatible(profile.diet, item) &&
      compatible(q.diet ?? "nonveg", item) &&
      (!jain || veg_type === "veg") &&
      (!q.vegType || veg_type === q.vegType)
    );
  });
  return {
    categories,
    jain,
    excluded: new Set<string>([...profile.allergens, ...(q.excludeAllergens ?? [])]),
    budget: q.maxTotal ?? profile.budget ?? 0,
  };
}
export function eligibility(
  dish: Item,
  open: boolean,
  km: number | null,
  q: Search,
  rules: ReturnType<typeof restrictions>,
  policy: Policy = baseline,
): Eligibility {
  const reasons: Eligibility["reasons"] = [];
  if (!open) reasons.push("RESTAURANT_CLOSED");
  if (!rules.categories.includes(dish.veg_type) || (rules.jain && !dish.jain_friendly))
    reasons.push("DIET_RESTRICTED");
  if (dish.allergens.some((a) => rules.excluded.has(a))) reasons.push("ALLERGEN_CONFLICT");
  if (dish.price < (q.minPrice ?? 0) || dish.price > (q.maxPrice ?? Infinity))
    reasons.push("PRICE_RESTRICTED");
  if (dish.spice_level < (q.minSpice ?? 0) || dish.spice_level > (q.maxSpice ?? 5))
    reasons.push("SPICE_RESTRICTED");
  if (km === null || km > (q.maxDistance ?? Infinity)) reasons.push("LOCATION_UNAVAILABLE");
  if (km !== null) {
    if (price(dish.price, km, policy.feePerStartedKm).estimatedTotal > rules.budget)
      reasons.push("BUDGET_EXCEEDED");
    if (estimate(km, dish.prep_minutes, policy.speedKmh).etaMinutes > (q.maxEta ?? Infinity))
      reasons.push("ETA_EXCEEDED");
  }
  return { eligible: !reasons.length, reasons };
}
