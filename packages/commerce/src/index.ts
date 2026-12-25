import {
  dishId,
  restaurantId,
  dishSearchSchema,
  discoverySchema,
  discoveryResponseSchema,
  restaurantSearchSchema,
  menuSchema,
  restaurantSchema,
  restaurantsSchema,
  dishSchema,
  dishesSchema,
  cuisinesSchema,
  isServiceableCityLocation,
  menuResponseSchema,
  type Profile,
  type Search,
  type RestaurantResult,
  type DishResult,
} from "@twiggy/shared";
import { read, type Reader } from "./repository.js";
import {
  baseline,
  distance,
  eligibility,
  estimate,
  price,
  readServiceRadiusKm,
  restrictions,
  type Policy,
} from "./policy.js";
export * from "./policy.js";
export * from "./cart/index.js";
export * from "./lifecycle/index.js";
export * from "./preferences/index.js";
export type { Reader, Candidate } from "./repository.js";
export type Resource =
  "discovery" | "restaurants" | "restaurant" | "menu" | "dishes" | "dish" | "cuisines";
export class SearchError extends Error {
  constructor(
    readonly status: 400 | 404 | 422,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
function absent(): never {
  throw new SearchError(404, "NOT_FOUND", "No accessible match.");
}
function normalize(v: string) {
  return v.toLowerCase().trim().replace(/\s+/g, " ");
}
function matches(v: string, term?: string) {
  return !term || normalize(v).includes(normalize(term));
}
function rank(v: string, term?: string) {
  if (!term) return 0;
  const name = normalize(v),
    t = normalize(term);
  return name === t ? 0 : name.startsWith(t) ? 1 : 2;
}
function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function sortKey(row: RestaurantResult | DishResult, q: Search) {
  const cost = "price" in row ? row.price : row.cheapestPrice;
  switch (q.sort) {
    case "price_asc":
      return cost;
    case "price_desc":
      return -cost;
    case "rating_desc":
      return -row.rating;
    case "distance_asc":
      return row.distanceKm;
    case "eta_asc":
      return row.etaMinutes;
    case "relevance":
      return rank(row.name, q.q);
  }
}
function page<T>(rows: T[], { page, limit }: Search) {
  const start = (page - 1) * limit,
    total = rows.length,
    totalPages = Math.ceil(total / limit);
  return {
    items: rows.slice(start, start + limit),
    pagination: { page, limit, total, totalPages, hasNextPage: page < totalPages },
  };
}
function query(resource: Resource, input: unknown, id?: string) {
  const dish = resource === "dishes" || resource === "dish" || resource === "menu";
  const parsed = (
    resource === "discovery"
      ? discoverySchema
      : resource === "menu"
        ? menuSchema
        : dish
          ? dishSearchSchema
          : restaurantSearchSchema
  ).safeParse(input);
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === "excludeAllergens"))
      throw new SearchError(400, "UNSUPPORTED_ALLERGEN", "Use supported allergen exclusions.");
    throw new SearchError(400, "INVALID_SEARCH", "Check filters, ranges and pagination.");
  }
  const q: Search & { dishName?: string } = parsed.data;
  if (resource === "dish" || resource === "restaurant" || resource === "menu") {
    const key = resource === "dish" ? "dishId" : "restaurantId";
    const target = (resource === "dish" ? dishId : restaurantId).safeParse(id);
    if (!target.success || (q[key] && q[key] !== target.data))
      throw new SearchError(400, "INVALID_ID", "Check the resource identifier.");
    q[key] = target.data;
  }
  q.openOnly ??= resource !== "menu" && resource !== "restaurant";
  if (dish) q.minDishRating = Math.max(q.minRating ?? 0, q.minDishRating ?? 0);
  else q.minRestaurantRating = Math.max(q.minRating ?? 0, q.minRestaurantRating ?? 0);
  return q;
}
export function catalogue(reader: Reader = read, policy: Policy = baseline) {
  return async function search(profile: Profile, resource: Resource, input: unknown, id?: string) {
    const q = query(resource, input, id);
    const { city, address } = profile;
    if (
      !city ||
      !address ||
      address.city !== city ||
      !profile.diet ||
      (!profile.budget && q.maxTotal === undefined)
    )
      throw new SearchError(
        422,
        "PROFILE_REQUIRED",
        "Set your city, delivery point, diet and budget.",
      );
    if (q.city && city !== q.city)
      throw new SearchError(
        422,
        "LOCATION_UNAVAILABLE",
        "Select a delivery address in the requested city.",
      );
    const radiusKm = policy.maxServiceRadiusKm ?? readServiceRadiusKm();
    if (!isServiceableCityLocation(city, address, radiusKm))
      throw new SearchError(
        422,
        "DELIVERY_LOCATION_UNSERVICEABLE",
        "Your saved delivery coordinates are outside the supported city service area.",
      );
    const rules = restrictions(profile, q);
    const rows = await reader({ owner: profile.id, city, q, rules });
    const restaurants: RestaurantResult[] = [],
      dishes: DishResult[] = [];
    const restaurantQuery =
      resource === "restaurants" || resource === "restaurant" || resource === "discovery";
    const representatives = new Map<string, DishResult>();
    for (const r of rows) {
      if (
        r.city !== city ||
        (q.restaurantId && r.id !== q.restaurantId) ||
        (q.openOnly && !r.is_open) ||
        r.rating < (q.minRestaurantRating ?? 0) ||
        !matches(r.cuisine, q.cuisine) ||
        !matches(r.name, q.restaurantName)
      )
        continue;
      if (restaurantQuery && !matches(r.name, q.q) && r.id !== q.q?.toUpperCase()) continue;
      if (resource === "cuisines" && !matches(r.cuisine, q.q)) continue;
      const km = distance(address, r);
      const info = { city, cuisine: r.cuisine, isOpen: r.is_open, openHours: r.open_hours };
      const header = { ...info, id: r.id, name: r.name, rating: r.rating };
      const local: DishResult[] = [];
      for (const d of r.dishes) {
        if (!matches(d.name, q.dishName)) continue;
        if ((q.dishId && d.id !== q.dishId) || d.rating < (q.minDishRating ?? 0)) continue;
        if (
          !restaurantQuery &&
          resource !== "cuisines" &&
          !matches(d.name, q.q) &&
          d.id !== q.q?.toUpperCase()
        )
          continue;
        const check = eligibility(d, r.is_open, km, q, rules, policy);
        if (check.reasons.some((reason) => reason !== "RESTAURANT_CLOSED" || q.openOnly)) continue;
        local.push(
          dishSchema.parse({
            ...info,
            id: d.id,
            name: d.name,
            rating: d.rating,
            price: d.price,
            prepMinutes: d.prep_minutes,
            spiceLevel: d.spice_level,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            allergens: d.allergens,
            restaurantName: r.name,
            restaurantId: r.id,
            restaurantRating: r.rating,
            orderable: check.eligible,
            ...estimate(km, d.prep_minutes, policy.speedKmh),
            ...price(d.price, km, policy.feePerStartedKm),
          }),
        );
      }
      if (resource === "menu")
        return menuResponseSchema.parse({ restaurant: header, ...page(local.sort(order), q) });
      const first = local[0];
      if (!first) continue;
      if (resource === "discovery") {
        representatives.set(
          r.id,
          local.reduce((a, b) =>
            b.price < a.price || (b.price === a.price && b.id < a.id) ? b : a,
          ),
        );
      }
      dishes.push(...local);
      const cheapestPrice = Math.min(...local.map((d) => d.price));
      restaurants.push({
        ...header,
        orderable: r.is_open,
        matchingDishes: local.length,
        cheapestPrice,
        cheapestTotal: Math.min(...local.map((d) => d.estimatedTotal)),
        deliveryFee: first.deliveryFee,
        ...estimate(km, Math.min(...local.map((d) => d.prepMinutes)), policy.speedKmh),
      });
    }
    function order(a: DishResult | RestaurantResult, b: DishResult | RestaurantResult) {
      return sortKey(a, q) - sortKey(b, q) || compare(a.id, b.id);
    }
    switch (resource) {
      case "menu":
        return absent();
      case "dish":
        return dishSchema.parse(dishes[0] ?? absent());
      case "restaurant":
        return restaurantSchema.parse(restaurants[0] ?? absent());
      case "discovery": {
        const { items, pagination } = page(restaurants.sort(order), q);
        return discoveryResponseSchema.parse({
          pagination,
          items: items.map((r) => {
            const d = representatives.get(r.id)!;
            const {
              id,
              name,
              price,
              estimatedTotal,
              etaMinutes,
              vegType,
              jainFriendly,
              allergens,
              spiceLevel,
              rating,
            } = d;
            return {
              ...r,
              representative: {
                id,
                name,
                price,
                estimatedTotal,
                etaMinutes,
                vegType,
                jainFriendly,
                allergens,
                spiceLevel,
                rating,
              },
            };
          }),
        });
      }
      case "restaurants":
        return restaurantsSchema.parse(page(restaurants.sort(order), q));
      case "dishes":
        return dishesSchema.parse(page(dishes.sort(order), q));
      case "cuisines":
        return cuisinesSchema.parse(
          page([...new Set(restaurants.map((r) => r.cuisine))].sort(compare), q),
        );
    }
  };
}

export { checkout } from "./checkout/service.js";
