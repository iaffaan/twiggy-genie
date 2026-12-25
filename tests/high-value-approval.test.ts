import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { checkout } from "@twiggy/commerce";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { provider, type Provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { digest, newToken } from "../apps/server/src/auth/tokens.js";
import { fixture, owner, profile, subject } from "./checkout-fixture.js";
import { connect, listen } from "./mcp-client.js";

let f: ReturnType<typeof fixture>;
vi.mock("@twiggy/database", () => ({ ping: async () => false, database: () => f }));
const start = Date.UTC(2026, 11, 25, 0, 0, 0);
const origin = "http://localhost:3000";

function setup(price = 2176, kind: "registered" | "evaluation" = "registered") {
  vi.spyOn(console, "info").mockImplementation(() => {});
  f = fixture();
  f.db.user.kind = kind;
  f.db.dishes[0]!.price = price;
  const user = { ...profile, id: owner.id, kind };
  const evalToken = newToken();
  const regJwt = "header.payload.signature";
  const otherJwt = "other.payload.signature";
  const otherUser = { ...user, id: randomUUID(), kind: "registered" as const };
  let elapsed = 0;
  let loginSubject: string | null = subject;
  let logoutOk = true;

  const auth: Provider = {
    ...provider,
    verify: vi.fn(async (token: string) => {
      if (token === regJwt) return subject;
      if (token === otherJwt) return "other-subject";
      if (token === "fresh-access") return loginSubject;
      return null;
    }),
    login: vi.fn(async ({ password }: { email: string; password: string }) =>
      password === "correct-horse-battery"
        ? { access: "fresh-access", refresh: "r", seconds: 3600 }
        : null,
    ),
    logout: vi.fn(async () => logoutOk),
  };

  const repo = {
    ...store,
    registered: vi.fn(async (sub: string) =>
      sub === subject
        ? { id: owner.id, kind: "registered" as const }
        : { id: otherUser.id, kind: "registered" as const },
    ),
    evaluation: vi.fn(async (hash: string) =>
      hash === digest(evalToken) && kind === "evaluation"
        ? { id: owner.id, kind: "evaluation" as const }
        : null,
    ),
    profile: vi.fn(async () => user),
  };

  const orders = checkout({
    clock: () => new Date(start + elapsed),
    ttl: 300,
  });
  const app = createApp(parseEnv({}), undefined, { repo, auth }, undefined, undefined, orders);
  const http = request(app);

  return {
    app,
    http,
    auth,
    regJwt,
    otherJwt,
    evalToken,
    orders,
    setLoginSubject: (s: string | null) => {
      loginSubject = s;
    },
    setLogoutOk: (ok: boolean) => {
      logoutOk = ok;
    },
    advance: (ms: number) => {
      elapsed += ms;
    },
    cookie: `tg_access=${regJwt}`,
    otherCookie: `tg_access=${otherJwt}`,
  };
}

it.each([
  [1999, false],
  [2000, false],
  [2001, true],
  [2176, true],
])(
  "enforces exact INR threshold boundary for %i -> requiresHighValueApproval=%s",
  async (amount, high) => {
    const { http, cookie } = setup(amount);
    const preview = await http
      .post("/api/orders/preview")
      .set("Origin", origin)
      .set("Cookie", cookie)
      .send({})
      .expect(200);
    expect(preview.body.total).toBe(amount);
    expect(preview.body.requiresHighValueApproval).toBe(high);
    if (!high) {
      const placed = await http
        .post("/api/orders")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send({ confirmationId: preview.body.confirmationId })
        .expect(200);
      expect(placed.body.status).toBe("PLACED");
      expect(placed.body.total).toBe(amount);
    } else {
      const blocked = await http
        .post("/api/orders")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send({ confirmationId: preview.body.confirmationId })
        .expect(409);
      expect(blocked.body.error.code).toBe("HIGH_VALUE_APPROVAL_REQUIRED");
    }
  },
);

it("completes genuine registered browser approval without leaking confirmationId or challengeId", async () => {
  const { http, cookie, auth } = setup(2176);
  const preview = await http
    .post("/api/orders/preview")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({})
    .expect(200);

  const pending = await http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(200);
  expect(pending.body).toMatchObject({
    status: "PENDING",
    total: 2176,
    cartVersion: 1,
    restaurant: { id: "R025", name: "Test" },
    delivery: { city: "Bengaluru", label: "Home", simulated: false },
  });
  const wire = JSON.stringify(pending.body);
  expect(wire).not.toContain(preview.body.confirmationId);
  expect(wire).not.toMatch(/challengeId|Private street|description|coordinates/i);

  // Wrong password fails closed.
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "user@example.com",
      password: "wrong-password",
    })
    .expect(403);

  // Wrong amount fails closed.
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2001,
      email: "user@example.com",
      password: "correct-horse-battery",
    })
    .expect(409);

  // Valid fresh reauthentication approves atomically and closes temporary session.
  const approved = await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "user@example.com",
      password: "correct-horse-battery",
    })
    .expect(200);
  expect(approved.body).toMatchObject({
    status: "APPROVED",
    previewId: pending.body.previewId,
    amount: 2176,
  });
  expect(auth.logout).toHaveBeenCalledWith("fresh-access");

  // Refreshing pending view persists APPROVED state.
  const afterRefresh = await http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(200);
  expect(afterRefresh.body.status).toBe("APPROVED");

  // Repeated approval fails cleanly.
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "user@example.com",
      password: "correct-horse-battery",
    })
    .expect(409);

  // Concurrent placement creates exactly one order and consumes approval.
  const [r1, r2] = await Promise.all([
    http
      .post("/api/orders")
      .set("Origin", origin)
      .set("Cookie", cookie)
      .send({ confirmationId: preview.body.confirmationId }),
    http
      .post("/api/orders")
      .set("Origin", origin)
      .set("Cookie", cookie)
      .send({ confirmationId: preview.body.confirmationId }),
  ]);
  expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  expect(f.db.orders).toHaveLength(1);
  expect(f.db.items).toHaveLength(0);

  // Post-placement pending view is empty.
  const none = await http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(200);
  expect(none.body).toEqual({ status: "NONE" });
});

it("rejects approval without touching cart and blocks subsequent placement", async () => {
  const { http, cookie } = setup(2176);
  const preview = await http
    .post("/api/orders/preview")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({})
    .expect(200);
  const pending = await http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(200);
  const cartBefore = structuredClone(f.db.items);

  const rejected = await http
    .post("/api/orders/approvals/reject")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({ previewId: pending.body.previewId })
    .expect(200);
  expect(rejected.body).toEqual({ status: "REJECTED", previewId: pending.body.previewId });
  expect(f.db.items).toEqual(cartBefore);
  expect(f.db.orders).toHaveLength(0);

  const denied = await http
    .post("/api/orders")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({ confirmationId: preview.body.confirmationId })
    .expect(409);
  expect(denied.body.error.code).toBe("PREVIEW_INVALIDATED");
});

it("detects expiry, cart/address/profile/price changes, cross-user attempts and CSRF violations", async () => {
  const { http, cookie, otherCookie, setLoginSubject, setLogoutOk, advance } = setup(2176);
  const preview = await http
    .post("/api/orders/preview")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({})
    .expect(200);
  const pending = await http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(200);

  // Missing Origin rejected (CSRF defense).
  await http
    .post("/api/orders/approvals/approve")
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "u@example.com",
      password: "correct-horse-battery",
    })
    .expect(403);

  // Cross-user approve & reject fail with 404.
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", otherCookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "other@example.com",
      password: "correct-horse-battery",
    })
    .expect(404);
  await http
    .post("/api/orders/approvals/reject")
    .set("Origin", origin)
    .set("Cookie", otherCookie)
    .send({ previewId: pending.body.previewId })
    .expect(404);

  // Mismatched Supabase subject fails closed.
  setLoginSubject("wrong-subject");
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "u@example.com",
      password: "correct-horse-battery",
    })
    .expect(409);
  setLoginSubject(subject);

  // Failed temporary session logout refuses approval.
  setLogoutOk(false);
  await http
    .post("/api/orders/approvals/approve")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      previewId: pending.body.previewId,
      amount: 2176,
      email: "u@example.com",
      password: "correct-horse-battery",
    })
    .expect(403);
  setLogoutOk(true);

  // Price change invalidates pending view.
  f.db.dishes[0]!.price = 2500;
  expect(
    (
      await http
        .get("/api/orders/approvals/pending")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200)
    ).body.status,
  ).toBe("INVALIDATED");
  f.db.dishes[0]!.price = 2176;

  // Cart version change invalidates pending view.
  f.db.cart.version = 2;
  expect(
    (
      await http
        .get("/api/orders/approvals/pending")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200)
    ).body.status,
  ).toBe("INVALIDATED");
  f.db.cart.version = 1;

  // Address change invalidates pending view.
  f.db.user.address.updatedAt = new Date(5000);
  expect(
    (
      await http
        .get("/api/orders/approvals/pending")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200)
    ).body.status,
  ).toBe("INVALIDATED");
  f.db.user.address.updatedAt = new Date(0);

  // Profile restriction change invalidates pending view.
  f.db.user.profile.updatedAt = new Date(5000);
  expect(
    (
      await http
        .get("/api/orders/approvals/pending")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200)
    ).body.status,
  ).toBe("INVALIDATED");
  f.db.user.profile.updatedAt = new Date(0);

  // Expiry at 300s reports EXPIRED and blocks approval.
  advance(300000);
  expect(
    (
      await http
        .get("/api/orders/approvals/pending")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200)
    ).body.status,
  ).toBe("EXPIRED");
  await http
    .post("/api/orders")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({ confirmationId: preview.body.confirmationId })
    .expect(409);
});

it("handles concurrent browser approvals safely and refuses evaluation bearers and forged flags", async () => {
  const reg = setup(2176, "registered");
  const preview = await reg.http
    .post("/api/orders/preview")
    .set("Origin", origin)
    .set("Cookie", reg.cookie)
    .send({})
    .expect(200);
  const pending = await reg.http
    .get("/api/orders/approvals/pending")
    .set("Origin", origin)
    .set("Cookie", reg.cookie)
    .expect(200);
  const payload = {
    previewId: pending.body.previewId,
    amount: 2176,
    email: "u@example.com",
    password: "correct-horse-battery",
  };
  const [a1, a2] = await Promise.all([
    reg.http
      .post("/api/orders/approvals/approve")
      .set("Origin", origin)
      .set("Cookie", reg.cookie)
      .send(payload),
    reg.http
      .post("/api/orders/approvals/approve")
      .set("Origin", origin)
      .set("Cookie", reg.cookie)
      .send(payload),
  ]);
  expect([a1.status, a2.status].sort()).toEqual([200, 409]);

  // Forged approval booleans rejected over REST.
  for (const flag of [
    { approved: true },
    { highValueApproved: true },
    { confirmedTwice: true },
    { skipApproval: true },
    { requiresHighValueApproval: false },
  ]) {
    await reg.http
      .post("/api/orders")
      .set("Origin", origin)
      .set("Cookie", reg.cookie)
      .send({ confirmationId: preview.body.confirmationId, ...flag })
      .expect(400);
  }

  // Evaluation bearers refused on all 3 browser approval routes and on MCP forged flags.
  const ev = setup(2176, "evaluation");
  await ev.http
    .get("/api/orders/approvals/pending")
    .auth(ev.evalToken, { type: "bearer" })
    .expect(403);
  await ev.http
    .post("/api/orders/approvals/approve")
    .auth(ev.evalToken, { type: "bearer" })
    .set("Origin", origin)
    .send(payload)
    .expect(403);
  await ev.http
    .post("/api/orders/approvals/reject")
    .auth(ev.evalToken, { type: "bearer" })
    .set("Origin", origin)
    .send({ previewId: pending.body.previewId })
    .expect(403);

  const url = await listen(ev.app);
  const client = await connect(url, ev.evalToken, "auto");
  const mcpPreview = await client.callTool({ name: "preview_order", arguments: {} });
  const confId = (mcpPreview.structuredContent as { confirmationId: string }).confirmationId;
  for (const flag of [
    { approved: true },
    { highValueApproved: true },
    { confirmedTwice: true },
    { skipApproval: true },
    { requiresHighValueApproval: false },
  ]) {
    const r = await client
      .callTool({ name: "place_order", arguments: { confirmationId: confId, ...flag } })
      .catch(() => null);
    expect(r === null || r.isError === true).toBe(true);
  }
  const blocked = await client.callTool({
    name: "place_order",
    arguments: { confirmationId: confId },
  });
  expect(blocked.isError).toBe(true);
  expect((blocked._meta?.error as { code: string; message: string }).code).toBe(
    "HIGH_VALUE_APPROVAL_REQUIRED",
  );
  expect((blocked._meta?.error as { message: string }).message).toContain("/approve");
  expect(f.db.orders).toHaveLength(0);
});
