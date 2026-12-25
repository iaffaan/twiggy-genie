import { readFileSync } from "node:fs";
import request from "supertest";
import { expect, it, vi } from "vitest";
import {
  DEFAULT_CITY_SERVICE_RADIUS_KM,
  cityCentres,
  formatCustomerTime,
  isServiceableCityLocation,
  isValidCoordinates,
} from "@twiggy/shared";
import { catalogue, checkout, createCartService, readServiceRadiusKm } from "@twiggy/commerce";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { fixture, owner, profile, subject } from "./checkout-fixture.js";
import { loadDataset } from "../packages/database/src/validate-dataset.js";
import { noDataset } from "./expected-dishes.js";

let f: ReturnType<typeof fixture>;
vi.mock("@twiggy/database", () => ({ ping: async () => false, database: () => f }));

it("formats customer timestamps with exactly one IST label including across midnight", () => {
  const morning = formatCustomerTime(new Date("2026-12-25T06:12:00.000Z"));
  expect(morning).toBe("25 Dec 2026, 11:42 IST");
  expect(morning.match(/\bIST\b/g)).toHaveLength(1);

  const midnight = formatCustomerTime(new Date("2026-12-24T20:30:00.000Z"));
  expect(midnight).toBe("25 Dec 2026, 02:00 IST");
  expect(midnight.match(/\bIST\b/g)).toHaveLength(1);

  // Confirm approval UI does not append a duplicate IST label or expose raw ISO expiry in prose.
  const page = readFileSync("apps/web/src/app/(account)/approve/page.tsx", "utf8");
  expect(page).not.toMatch(/expiryIst\}\s*IST/);
  expect(page).not.toMatch(/formatCustomerTime\([^)]+\)\}(?:\s|\{" "\})*IST/);
  expect(page).not.toContain("({state.expiresAt})");
});

it("validates coordinates, radius config, city centres and mismatches deterministically", () => {
  for (const [city, [lat, lng]] of Object.entries(cityCentres)) {
    expect(isServiceableCityLocation(city, { lat, lng })).toBe(true);
  }
  expect(isValidCoordinates({ lat: NaN, lng: 77.58 })).toBe(false);
  expect(isValidCoordinates({ lat: Infinity, lng: 77.58 })).toBe(false);
  expect(isValidCoordinates({ lat: 91, lng: 77.58 })).toBe(false);
  expect(isValidCoordinates({ lat: 12.97, lng: -181 })).toBe(false);

  // Mismatched Delhi coordinates under Bengaluru city and far unsupported coordinates (~1453 km).
  expect(isServiceableCityLocation("Bengaluru", { lat: 28.622484, lng: 77.214566 })).toBe(false);
  expect(isServiceableCityLocation("Bengaluru", { lat: 26.0, lng: 77.587095 })).toBe(false);
  expect(isServiceableCityLocation("UnknownCity", { lat: 12.968013, lng: 77.587095 })).toBe(false);

  expect(readServiceRadiusKm({})).toBe(DEFAULT_CITY_SERVICE_RADIUS_KM);
  expect(readServiceRadiusKm({ MAX_SERVICE_RADIUS_KM: "35" })).toBe(35);
  for (const bad of ["0", "-5", "201", "abc"]) {
    expect(() => readServiceRadiusKm({ MAX_SERVICE_RADIUS_KM: bad })).toThrow();
  }
});

it.skipIf(noDataset)(
  "accepts all 120 supplied restaurants within the default 50 km city radius",
  () => {
    const data = loadDataset();
    expect(data.restaurants).toHaveLength(120);
    for (const r of data.restaurants) {
      expect(isServiceableCityLocation(r.city, { lat: r.lat, lng: r.lng })).toBe(true);
    }
  },
);

it("blocks unserviceable locations across profile, discovery, cart and checkout while allowing recovery and removal", async () => {
  f = fixture();
  const origin = "http://localhost:3000";
  const cookie = "tg_access=header.payload.signature";
  const repo = {
    ...store,
    registered: vi.fn(async () => owner),
    profile: vi.fn(async (_who, patch) => ({
      ...profile,
      ...(patch ? { address: { ...profile.address!, ...patch.address } } : {}),
    })),
  };
  const app = createApp(parseEnv({}), undefined, {
    repo,
    auth: { ...provider, verify: async () => subject },
  });

  // PATCH /api/profile rejects mismatched Delhi coordinates under Bengaluru.
  const badPatch = await request(app)
    .patch("/api/profile")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      city: "Bengaluru",
      address: { label: "Home", text: "Test", lat: 28.622484, lng: 77.214566 },
    })
    .expect(422);
  expect(badPatch.body.error.code).toBe("DELIVERY_LOCATION_UNSERVICEABLE");

  // Recovering an invalid saved address with valid Bengaluru coordinates succeeds.
  await request(app)
    .patch("/api/profile")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      city: "Bengaluru",
      address: { label: "Home", text: "Test", lat: 12.968013, lng: 77.587095 },
    })
    .expect(200);

  // Move saved profile to unserviceable coordinates (~1453 km away, matching the owner's 4360-min observation).
  const badProfile = {
    ...profile,
    address: { ...profile.address!, lat: 26.0, lng: 77.587095 },
  };
  f.db.user.address = { ...badProfile.address, updatedAt: new Date(0) };

  // Discovery fails closed with DELIVERY_LOCATION_UNSERVICEABLE.
  const search = catalogue(async () => []);
  await expect(search(badProfile, "discovery", {})).rejects.toMatchObject({
    status: 422,
    code: "DELIVERY_LOCATION_UNSERVICEABLE",
  });

  // Cart add/set rejected, preview blocked, getCart omits bogus ETA and marks ineligible, remove/clear still work.
  const cart = createCartService();
  await expect(cart.addItem(badProfile, { dishId: "D0618" })).rejects.toMatchObject({
    status: 422,
    code: "DELIVERY_LOCATION_UNSERVICEABLE",
  });
  const viewed = await cart.getCart(badProfile);
  expect(viewed.etaMinutes).toBeNull();
  expect(viewed.travelMinutes).toBeNull();
  expect(viewed.checkoutEligible).toBe(false);

  await expect(checkout().preview(owner, {})).rejects.toMatchObject({
    status: 422,
    code: "DELIVERY_LOCATION_UNSERVICEABLE",
  });

  const removed = await cart.removeItem(badProfile, "D0618");
  expect(removed.itemCount).toBe(0);
});
