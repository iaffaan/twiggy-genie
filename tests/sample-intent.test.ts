import { randomUUID } from "node:crypto";
import { expectedDishes, noDataset } from "./expected-dishes.js";
import request from "supertest";
import { expect, it } from "vitest";
import { catalogue } from "@twiggy/commerce";
import { dishesSchema, type Profile } from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { centres, digest, newToken } from "../apps/server/src/auth/tokens.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { loadDataset } from "../packages/database/src/validate-dataset.js";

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
