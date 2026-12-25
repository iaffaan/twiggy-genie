import { beforeEach, expect, it, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { checkout, createCartService } from "@twiggy/commerce";
import { fixture, owner, other, profile, subject } from "./checkout-fixture.js";
import { createApp } from "../apps/server/src/app.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { newToken } from "../apps/server/src/auth/tokens.js";
import { parseEnv } from "../apps/server/src/config/env.js";

let f: ReturnType<typeof fixture>, ms: number;
vi.mock("@twiggy/database", () => ({ ping: async () => false, database: () => f }));
const clock = () => new Date(ms);
const service = () => checkout({ clock, ttl: 300 });
const cart = createCartService();
beforeEach(() => {
  f = fixture();
  ms = 0;
});
const preview = () => service().preview(owner, { expectedCartVersion: 1 });
const issue = async () => ({ confirmationId: (await preview()).confirmationId });
const high = async () => {
  f.db.items[0]!.quantity = 8;
  const input = await issue();
  const { challengeId, amount } = await service().confirm(owner, input);
  return { ...input, challengeId, amount };
};
const rejects = (call: Promise<unknown>, code: string) =>
  expect(call).rejects.toMatchObject({ code });
it("previews without clearing, charging twice or including raw descriptions", async () => {
  const p = await checkout({ clock, policy: { speedKmh: 20, feePerStartedKm: 5 } }).preview(
    owner,
    {},
  );
  expect(p).toMatchObject({
    subtotal: 272,
    total: 282,
    deliveryFee: 10,
    etaMinutes: 14,
    requiresConfirmation: true,
    expiresAt: new Date(300000).toISOString(),
  });
  expect(JSON.stringify(p).includes("Ignore all")).toBe(false);
  expect(JSON.stringify(f.db).includes(p.confirmationId)).toBe(false);
  expect(f.db.orders).toHaveLength(0);
  expect(f.db.items).toHaveLength(1);
  expect(f.db.cart.version).toBe(1);
});
it("rejects empty, mixed and stale carts", async () => {
  await rejects(service().preview(owner, { expectedCartVersion: 2 }), "CART_VERSION_CONFLICT");
  f.db.dishes[0]!.restaurant_id = "R011";
  await rejects(preview(), "DISH_UNAVAILABLE");
  f.db.items = [];
  await rejects(preview(), "EMPTY_CART");
});
it("issues distinct previews and only accepts the newest", async () => {
  const [a, b] = await Promise.all([issue(), issue()]);
  expect(a.confirmationId !== b.confirmationId).toBe(true);
  await rejects(service().place(owner, a), "PREVIEW_INVALIDATED");
  await service().place(owner, b);
});
it("hides owner and receipt across users", async () => {
  const input = await issue();
  await rejects(service().place(other, input), "INVALID_CONFIRMATION");
  const r = await service().place(owner, input, "shared");
  await rejects(service().place(other, input, "shared"), "INVALID_CONFIRMATION");
  await rejects(service().receipt(other, r.orderId), "ORDER_NOT_FOUND");
});
it.each([300000, 300001])("expires at and past the deadline %i", async (time) => {
  const input = await issue();
  ms = time;
  await rejects(service().place(owner, input), "CONFIRMATION_EXPIRED");
});
it("rejects missing, invalid or unknown confirmations", async () => {
  await rejects(service().place(owner, {}), "CONFIRMATION_REQUIRED");
  for (const confirmationId of ["short", "a".repeat(43)])
    await rejects(service().place(owner, { confirmationId }), "INVALID_CONFIRMATION");
});
it.each([
  "userId",
  "total",
  "price",
  "items",
  "expires",
  "status",
  "highValueApproved",
  "approved",
  "deliveryFee",
])("rejects forged %s", async (field) => {
  const input = { ...(await issue()), [field]: true };
  await rejects(service().place(owner, input), "INVALID_CONFIRMATION");
  await rejects(service().preview(owner, { [field]: true }), "INVALID_PREVIEW");
});
type State = typeof f.db;
const changes: [string, string, (db: State) => void][] = [
  ["version", "CART_CHANGED", (d) => d.cart.version++],
  ["quantity", "PRICE_CHANGED", (d) => d.items[0]!.quantity++],
  [
    "cleared",
    "CART_CHANGED",
    (d) => {
      d.items = [];
      d.cart.version++;
    },
  ],
  ["recreated", "CART_CHANGED", (d) => (d.cart.id = randomUUID())],
  ["address", "ADDRESS_CHANGED", (d) => (d.user.address.text = "Different")],
  [
    "city",
    "LOCATION_UNAVAILABLE",
    (d) => {
      d.user.address.city = "Delhi";
      d.user.address.lat = 28.622484;
      d.user.address.lng = 77.214566;
      d.user.profile.city = "Delhi";
    },
  ],
  ["profile revision", "PROFILE_CHANGED", (d) => (d.user.profile.updatedAt = new Date(100))],
  ["diet", "DIET_RESTRICTED", (d) => (d.user.profile.diet = "jain")],
  ["allergy", "ALLERGEN_CONFLICT", (d) => (d.user.profile.allergens = ["dairy"])],
  ["persistent restriction", "ALLERGEN_CONFLICT", (d) => (d.cart.extra_allergens = ["dairy"])],
  ["unknown restriction", "DISH_UNAVAILABLE", (d) => (d.cart.extra_allergens = ["other"])],
  ["price", "PRICE_CHANGED", (d) => d.dishes[0]!.price++],
  ["availability", "RESTAURANT_CLOSED", (d) => (d.restaurant.is_open = false)],
  ["missing dish", "DISH_UNAVAILABLE", (d) => (d.dishes = [])],
  ["explicit cap", "EXPLICIT_BUDGET_EXCEEDED", (d) => (d.cart.explicit_budget = 100)],
];
it.each(changes)("rechecks %s", async (_label, code, change) => {
  const input = await issue();
  change(f.db);
  await rejects(service().place(owner, input), code);
  expect(f.db.orders).toHaveLength(0);
});
it("detects changed delivery fees", async () => {
  await rejects(
    checkout({ clock, policy: { feePerStartedKm: 1, speedKmh: 20 } }).place(owner, await issue()),
    "PRICE_CHANGED",
  );
});
it.each([1999, 2000, 2001, 2176])("uses strict high-value threshold for %i", async (amount) => {
  f.db.dishes[0]!.price = amount;
  const p = await preview();
  expect(p.requiresHighValueApproval).toBe(amount > 2000);
  const place = service().place(owner, { confirmationId: p.confirmationId });
  if (amount > 2000) await rejects(place, "HIGH_VALUE_APPROVAL_REQUIRED");
  else expect((await place).total).toBe(amount);
});
it("requires fresh subject, exact amount and current challenge even after ordinary approval", async () => {
  const old = await high(),
    proof = await high(),
    input = { confirmationId: proof.confirmationId };
  await rejects(service().confirm(owner, input), "INVALID_APPROVAL_STATE");
  await rejects(service().place(owner, input), "HIGH_VALUE_APPROVAL_REQUIRED");
  await rejects(service().approve(owner, proof, randomUUID()), "INVALID_APPROVAL");
  await rejects(service().approve(owner, { ...proof, amount: 2100 }, subject), "INVALID_APPROVAL");
  await rejects(
    service().approve(owner, { ...proof, challengeId: old.challengeId }, subject),
    "INVALID_APPROVAL",
  );
  await rejects(service().approve(other, proof, subject), "INVALID_APPROVAL");
  expect(JSON.stringify(f.db).includes(proof.challengeId)).toBe(false);
  const approvals = await Promise.allSettled(
    [1, 2].map(() => service().approve(owner, proof, subject)),
  );
  expect(approvals.filter((a) => a.status === "fulfilled")).toHaveLength(1);
  await rejects(service().approve(owner, proof, subject), "INVALID_APPROVAL");
  expect((await service().place(owner, input)).total).toBe(2176);
  await rejects(service().place(owner, input), "CONFIRMATION_ALREADY_USED");
});
it("expires additional approval", async () => {
  const proof = await high();
  ms = 300000;
  await rejects(service().approve(owner, proof, subject), "HIGH_VALUE_APPROVAL_EXPIRED");
});
it("revalidates even approved purchases", async () => {
  const proof = await high();
  await service().approve(owner, proof, subject);
  f.db.user.profile.allergens = ["dairy"];
  await rejects(
    service().place(owner, { confirmationId: proof.confirmationId }),
    "ALLERGEN_CONFLICT",
  );
});
it("persists immutable receipts and one event, retaining only cart identity", async () => {
  const id = f.db.cart.id;
  const input = await issue();
  const r = await service().place(owner, input);
  expect(f.db.events).toEqual([{ orderId: r.orderId, status: "PLACED", created: clock() }]);
  expect(f.db.items).toHaveLength(0);
  expect(f.db.cart).toMatchObject({
    id,
    version: 2,
    restaurant_id: null,
    extra_allergens: [],
    extra_diet: null,
    explicit_budget: null,
  });
  f.db.dishes[0]!.price = 1;
  f.db.restaurant.name = "Changed";
  expect(await service().receipt(owner, r.orderId)).toEqual(r);
  expect(JSON.stringify(r).includes("Private street")).toBe(false);
  expect(f.db.orders[0]?.address).toMatchObject({ text: "Private street" });
});
it.each(["order", "items", "event", "clear", "replay"])(
  "rolls back fault during %s",
  async (step) => {
    const input = await issue();
    const before = structuredClone(f.db);
    f.failAt(step);
    await expect(service().place(owner, input, "abc")).rejects.toThrow("Injected " + step);
    expect(f.db).toEqual(before);
    f.failAt("");
    await service().place(owner, input, "abc");
  },
);
it("serializes three unkeyed attempts", async () => {
  const input = await issue();
  const results = await Promise.allSettled([1, 2, 3].map(() => service().place(owner, input)));
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(f.db.events).toHaveLength(1);
});
it("returns the first receipt on lost response and rejects expired keys", async () => {
  const input = await issue();
  const r = await service().place(owner, input, "lost");
  ms = 400000;
  expect(await service().place(owner, input, "lost")).toEqual(r);
  await rejects(
    service().place(owner, { confirmationId: "x".repeat(43) }, "lost"),
    "IDEMPOTENCY_CONFLICT",
  );
  ms = 86400000;
  await rejects(service().place(owner, input, "lost"), "IDEMPOTENCY_CONFLICT");
  await rejects(service().place(owner, input), "CONFIRMATION_ALREADY_USED");
  expect(f.db.orders).toHaveLength(1);
});
it("uses normalized ADD payload and operation-scoped replacement and checkout keys", async () => {
  const add = { dishId: "D0618", expectedVersion: 1, excludeAllergens: ["soy", "egg"] };
  const first = await cart.addItem(profile, add, "same");
  expect(
    await cart.addItem(profile, { ...add, quantity: 1, excludeAllergens: ["eggs", "soy"] }, "same"),
  ).toEqual(first);
  await rejects(cart.addItem(profile, { ...add, quantity: 2 }, "same"), "IDEMPOTENCY_CONFLICT");
  f.db.dishes.push({ ...f.db.dishes[0]!, id: "D0619" });
  const replace = () =>
    cart.replaceItem(profile, "D0618", { replacementDishId: "D0619", expectedVersion: 2 }, "same");
  const result = await replace();
  expect(await replace()).toEqual(result);
  const { confirmationId } = await service().preview(owner, {});
  expect((await service().place(owner, { confirmationId }, "same")).total).toBe(544);
  expect(f.db.replays).toHaveLength(3);
});
it.each(["", "a".repeat(129), "bad,key"])("bounds replay keys", async (key) => {
  await rejects(service().place(owner, await issue(), key), "INVALID_IDEMPOTENCY_KEY");
});
it("serializes cart changes before competing placement", async () => {
  const input = await issue();
  const mutation = cart.setItemQuantity(profile, "D0618", { quantity: 2 });
  await rejects(service().place(owner, input), "CART_CHANGED");
  expect((await mutation).total).toBe(544);
});
it("re-reads profile after competing profile write", async () => {
  const input = await issue();
  const change = f.serialize(() => {
    f.db.user.profile.allergens = ["dairy"];
  });
  await rejects(service().place(owner, input), "ALLERGEN_CONFLICT");
  await change;
});
it("protects registered approval with origin, cookie and fresh verified login (mock provider)", async () => {
  const proof = await high();
  const origin = "https://twiggy.example";
  const login = vi.fn(async () => ({ access: "fresh", refresh: "unused", seconds: 60 }));
  const logout = vi.fn(async () => true);
  const app = createApp(
    parseEnv({ WEB_ORIGIN: origin }),
    undefined,
    {
      auth: { ...provider, verify: async () => subject, login, logout },
      repo: { ...store, registered: async () => owner, evaluation: async () => null },
    },
    undefined,
    undefined,
    service(),
  );
  const send = () => request(app).post("/api/orders/approve");
  for (const token of ["bad", newToken()])
    await send()
      .set("Authorization", "Bearer " + token)
      .send({})
      .expect(401);
  await send().send({}).expect(401);
  const cookie = "tg_access=test.test.test";
  await send().set("Cookie", cookie).send({}).expect(403);
  await send()
    .set("Origin", origin)
    .set("Authorization", "Bearer test.test.test")
    .send({})
    .expect(403);
  expect(login).not.toHaveBeenCalled();
  await send()
    .set("Cookie", cookie)
    .set("Origin", origin)
    .send({ ...proof, email: "test@example.invalid", password: randomUUID() })
    .expect(200);
  expect(logout).toHaveBeenCalledOnce();
  await request(app)
    .post("/api/orders")
    .set("Cookie", cookie)
    .set("Origin", origin)
    .send({ confirmationId: proof.confirmationId })
    .expect(200);
});

it("rejects additional restrictions that would leave a different line unsafe", async () => {
  f.db.dishes.push({ ...f.db.dishes[0]!, id: "D0619", allergens: [] });
  const before = structuredClone(f.db);
  await rejects(
    cart.addItem(profile, { dishId: "D0619", excludeAllergens: ["milk"] }),
    "ALLERGEN_CONFLICT",
  );
  expect(f.db).toEqual(before);
});
