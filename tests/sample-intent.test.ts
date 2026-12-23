import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import request from "supertest";
import { expect, it } from "vitest";
import { catalogue } from "@twiggy/commerce";
import { dishesSchema, type Profile } from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { centres, digest, newToken } from "../apps/server/src/auth/tokens.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { loadDataset, type Catalogue } from "../packages/database/src/validate-dataset.js";

// Independent spherical law of cosines, fixed to the v1 Bengaluru evaluation point.
function expectedDishes({ restaurants, dishes }: Catalogue) {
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
const noDataset = ["restaurants", "dishes"].every(
  (name) => !existsSync(new URL("../data/" + name + ".json", import.meta.url)),
);
it.skipIf(noDataset)(
  "returns the complete spicy Bengaluru vegetarian peanut-free sample from the original dataset",
  async () => {
    const data = loadDataset();
    const expected = expectedDishes(data);
    expect(expected.map((d) => d.id)).toEqual(["D0618", "D1815", "D2114", "D2421"]);
    const [lat, lng] = centres.Bengaluru;
    expect([lat, lng]).toEqual([12.968013, 77.587095]);
    const profile: Profile = {
      id: randomUUID(),
      kind: "evaluation",
      displayName: null,
      complete: true,
      city: "Bengaluru",
      budget: 300,
      diet: "veg",
      allergens: ["peanut"],
      address: { lat, lng, city: "Bengaluru", simulated: true, label: null, text: null },
    };
    const token = newToken();
    const api = createApp(
      parseEnv({}),
      async () => true,
      {
        auth: provider,
        repo: {
          ...store,
          evaluation: async (hash) =>
            hash === digest(token) ? { id: profile.id, kind: profile.kind } : null,
          profile: async (who) => (who.id === profile.id ? profile : null),
        },
      },
      catalogue(async () =>
        data.restaurants.map((r) => ({
          ...r,
          dishes: data.dishes.filter((d) => d.restaurant_id === r.id),
        })),
      ),
    );
    const response = await request(api)
      .get("/api/dishes?maxTotal=300&minSpice=4&maxEta=30")
      .set("Authorization", "Bearer " + token)
      .expect(200);
    const { items, pagination } = dishesSchema.parse(response.body);
    expect(pagination).toEqual({
      page: 1,
      limit: 20,
      total: expected.length,
      totalPages: 1,
      hasNextPage: false,
    });
    expect(items).toMatchObject(expected);
    for (const row of items) {
      expect(row).toMatchObject({
        city: "Bengaluru",
        isOpen: true,
        orderable: true,
        vegType: "veg",
        deliveryFee: 0,
      });
      expect(row.allergens).not.toContain("peanut");
    }
  },
);
