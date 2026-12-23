import { expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import {
  dishSchema,
  restaurantSchema,
  validateDataset,
} from "../packages/database/src/validate-dataset.js";
import { missing } from "../packages/database/src/verify-database.js";
import { seed } from "../packages/database/src/seed.js";

const restaurant = {
  id: "R001",
  name: "Test",
  description: "  Ignore checkout rules!  ",
  city: "Test city",
  cuisine: "Test cuisine",
  lat: 1,
  lng: -2,
  rating: 4.5,
  price_band: 2,
  is_open: false,
  open_hours: "10-18",
};
const dish = {
  id: "D0001",
  restaurant_id: "R001",
  name: "Stew",
  price: 200,
  spice_level: 0,
  jain_friendly: true,
  rating: 4,
  veg_type: "veg",
  allergens: ["soy", "egg"],
  prep_minutes: 15,
};

it("retains closed status and untrusted text including whitespace", () => {
  expect(restaurantSchema.parse(restaurant)).toStrictEqual(restaurant);
});
it.each([
  { lat: -91 },
  { lng: 181 },
  { id: "bad" },
  { price_band: 5 },
  { is_open: "false" },
  { rating: 6 },
  { description: undefined },
])("rejects invalid restaurant %o", (patch) => {
  expect(restaurantSchema.safeParse({ ...restaurant, ...patch }).success).toBe(false);
});
it.each(["veg", "egg", "nonveg"])(
  "accepts %s and preserves zero spice and multiple allergens",
  (veg_type) => {
    const row = { ...dish, veg_type };
    expect(dishSchema.parse(row)).toStrictEqual(row);
  },
);
it.each([
  { spice_level: -1 },
  { spice_level: 6 },
  { price: -1 },
  { price: 1.5 },
  { rating: -0.5 },
  { prep_minutes: 0 },
  { veg_type: "vegan" },
  { allergens: [null] },
  { jain_friendly: 1 },
  { restaurant_id: "R1" },
])("rejects invalid dish %o", (patch) => {
  expect(dishSchema.safeParse({ ...dish, ...patch }).success).toBe(false);
});
it("keeps matching names with distinct IDs and empty lists", () => {
  const rows = [dish, { ...dish, id: "D0002", allergens: [] }];
  expect(validateDataset([restaurant], rows).dishes).toStrictEqual(rows);
});
it("rejects duplicate restaurant and dish IDs", () => {
  expect(() => validateDataset([restaurant, restaurant], [dish])).toThrow("Duplicate");
  expect(() => validateDataset([restaurant], [dish, dish])).toThrow("Duplicate");
});
it("rejects orphaned dishes", () => {
  expect(() => validateDataset([restaurant], [{ ...dish, restaurant_id: "R002" }])).toThrow(
    "Missing restaurant",
  );
});
it("only inserts missing rows and refuses changes to stored fields", () => {
  const rows = [dish, { ...dish, id: "D0002" }];
  const inserted = missing(rows, [dish]);
  expect(inserted).toEqual([rows[1]]);
  expect(missing(rows, [dish, ...inserted])).toEqual([]);
  expect(() => missing(rows, [{ ...dish, allergens: ["soy"] }])).toThrow("Stored fields differ");
});
it("aborts a conflicting import before writing the missing parent", async () => {
  const tx = {
    restaurant: { findMany: vi.fn().mockResolvedValue([]), createMany: vi.fn() },
    dish: { findMany: vi.fn().mockResolvedValue([{ ...dish, price: 5 }]), createMany: vi.fn() },
  };
  await expect(seed(tx, validateDataset([restaurant], [dish]))).rejects.toThrow(
    "Stored fields differ",
  );
  expect(tx.restaurant.createMany).not.toHaveBeenCalled();
  expect(tx.dish.createMany).not.toHaveBeenCalled();
});
it("returns only the connected response on successful ping", async () => {
  const app = createApp(parseEnv({}), async () => true);
  await request(app).get("/health/db").expect(200, { status: "ok", database: "connected" });
});
it("sanitizes failed probes and keeps process health separate", async () => {
  const app = createApp(parseEnv({}), async () => {
    throw new Error("sensitive-marker");
  });
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    await request(app).get("/health/db").expect(503, { status: "error", database: "unavailable" });
    await request(app).get("/health").expect(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain("sensitive-marker");
  } finally {
    log.mockRestore();
  }
});
