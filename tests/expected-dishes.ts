import { existsSync } from "node:fs";
import type { Catalogue } from "../packages/database/src/validate-dataset.js";
// Independent spherical law of cosines, fixed to the v1 Bengaluru evaluation point.
export function expectedDishes({ restaurants, dishes }: Catalogue) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const radians = Math.PI / 180;
  const origin = 12.968013 * radians;
  return dishes
    .flatMap((d) => {
      const r = byId.get(d.restaurant_id);
      if (
        !r ||
        r.city !== "Bengaluru" ||
        !r.is_open ||
        d.veg_type !== "veg" ||
        d.allergens.includes("peanut") ||
        d.price > 300 ||
        d.spice_level < 4
      )
        return [];
      const lat = r.lat * radians;
      const cosine =
        Math.sin(origin) * Math.sin(lat) +
        Math.cos(origin) * Math.cos(lat) * Math.cos((77.587095 - r.lng) * radians);
      const km = 6371 * Math.acos(Math.max(-1, Math.min(1, cosine)));
      const travelMinutes = Math.ceil(km * 3); // 20 km/h, no delivery charge
      const etaMinutes = d.prep_minutes + travelMinutes;
      return etaMinutes <= 30
        ? [
            {
              id: d.id,
              restaurantId: r.id,
              estimatedTotal: d.price,
              spiceLevel: d.spice_level,
              prepMinutes: d.prep_minutes,
              travelMinutes,
              etaMinutes,
            },
          ]
        : [];
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

// A clean checkout excludes both source files. A partial copy must fail validation.
export const noDataset = ["restaurants", "dishes"].every(
  (name) => !existsSync(new URL("../data/" + name + ".json", import.meta.url)),
);
