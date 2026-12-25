import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, it, expect, vi } from "vitest";
import {
  evaluationSchema,
  patchSchema,
  preferences,
  cities,
  type Identity,
  type Profile,
} from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import {
  centres,
  digest,
  eligible,
  usable,
  newToken,
  opaque,
} from "../apps/server/src/auth/tokens.js";
import type { Services } from "../apps/server/src/auth/routes.js";

const origin = "http://localhost:3000";
const login = { email: "member@example.invalid", password: "fixture-only" };
const input = { city: "Mumbai", diet: "veg", allergens: ["peanuts"] };
const access = "mock.session.value";
const session = { access, seconds: 3600, refresh: "mock-refresh" };
function fixture() {
  const profiles = new Map<string, Profile>();
  const tokens = new Map<string, { id: string; expiresAt: Date; revokedAt: Date | null }>();
  const subject = randomUUID();
  const registered: Identity = { id: randomUUID(), kind: "registered" };
  const services: Services = {
    delegations: {
      issue: async () => {
        throw new Error("Unused in identity unit fixture");
      },
      resolve: async () => null,
      revoke: async () => {},
      revokeAllForUser: async () => 0,
    },
    auth: {
      signup: async () => "confirm",
      login: async (credentials) => (credentials.password === login.password ? session : null),
      verify: async (token) => (token === access ? subject : null),
      refresh: async (v) => (v === session.refresh ? session : null),
      logout: async (v) => v === access,
    },
    repo: {
      issue: async (p, hash, expiresAt) => {
        const id = randomUUID();
        tokens.set(hash, { id, expiresAt, revokedAt: null });
        profiles.set(id, {
          ...p,
          id,
          kind: "evaluation",
          complete: true,
          displayName: null,
          address: null,
        });
      },
      registered: async (id) => (id === subject ? registered : null),
      evaluation: async (hash) => {
        const row = tokens.get(hash);
        return row && usable(row) ? { id: row.id, kind: "evaluation" } : null;
      },
      revoke: async (hash) => {
        const row = tokens.get(hash);
        if (row) row.revokedAt = new Date();
      },
      profile: async (who, patch) => {
        const current = profiles.get(who.id);
        if (!current) return null;
        if (patch?.budget) current.budget = patch.budget;
        return current;
      },
    },
  };
  const app = createApp(parseEnv({}), async () => true, services);
  const http = request(app);
  async function mint() {
    const r = await http.post("/api/eval/token").send(input);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body)).toEqual(["token"]);
    expect(r.headers["cache-control"]).toBe("no-store");
    return String(r.body.token);
  }
  return { app, http, mint, services, tokens, registered };
}
describe("registered sessions with a mock Supabase provider", () => {
  it("keeps pending registrations out of the application store", async () => {
    const { http, services } = fixture();
    const map = vi.spyOn(services.repo, "registered");
    await http
      .post("/api/auth/signup")
      .set("Origin", origin)
      .send(login)
      .expect(202, { status: "confirmation_required" });
    expect(map).not.toHaveBeenCalled();
  });
  it("issues cookies only after verified signup", async () => {
    const { http, services, registered } = fixture();
    services.auth.signup = async () => session;
    const r = await http
      .post("/api/auth/signup")
      .set("Origin", origin)
      .send(login)
      .expect(200, registered);
    expect(r.headers["set-cookie"]).toHaveLength(2);
  });
  it("persists login, refreshes and clears the session without returning provider secrets", async () => {
    const { app, registered, services } = fixture();
    const agent = request.agent(app);
    const refresh = vi.spyOn(services.auth, "refresh");
    const out = vi.spyOn(services.auth, "logout");
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const signed = await agent
        .post("/api/auth/login")
        .set("Origin", origin)
        .send(login)
        .expect(200, registered);
      expect(String(signed.headers["set-cookie"])).toMatch(/HttpOnly.*SameSite=Strict/);
      await agent.get("/api/auth/me").expect(200, registered);
      await agent.post("/api/auth/refresh").set("Origin", origin).expect(200, registered);
      expect(refresh).toHaveBeenCalledOnce();
      await agent.post("/api/auth/logout").set("Origin", origin).expect(204);
      expect(out).toHaveBeenCalledOnce();
      await agent.get("/api/auth/me").expect(401);
      for (const value of [access, session.refresh, login.password])
        expect(JSON.stringify(log.mock.calls).includes(value)).toBe(false);
    } finally {
      log.mockRestore();
    }
  });
  it("rejects invalid passwords and expired refresh cookies", async () => {
    const { http } = fixture();
    await http
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({ ...login, password: "wrong" })
      .expect(401);
    await http
      .post("/api/auth/refresh")
      .set("Origin", origin)
      .set("Cookie", "tg_refresh=expired")
      .expect(401);
  });
  it("rejects unconfirmed accounts", async () => {
    const { http, services } = fixture();
    services.auth.login = async () => "confirm";
    await http.post("/api/auth/login").set("Origin", origin).send(login).expect(403);
  });
  it("requires the configured origin on cookie mutations", async () => {
    const { http } = fixture();
    await http.post("/api/auth/login").send(login).expect(403);
    await http
      .patch("/api/profile")
      .set("Cookie", "tg_access=" + access)
      .set("Origin", "https://elsewhere.invalid")
      .send({ budget: 1 })
      .expect(403);
  });
  it("sets Secure in production", async () => {
    const { services } = fixture();
    const app = createApp(parseEnv({ NODE_ENV: "production" }), async () => true, services);
    const r = await request(app)
      .post("/api/auth/login")
      .set("Origin", origin)
      .send(login)
      .expect(200);
    expect(String(r.headers["set-cookie"])).toContain("Secure");
  });
  it("rejects failed JWT verification without trying evaluation or trusting an existing cookie", async () => {
    const { services, http } = fixture();
    const lookup = vi.spyOn(services.repo, "evaluation");
    await http
      .get("/api/auth/me")
      .set("Cookie", "tg_access=" + access)
      .set("Authorization", "Bearer forged.payload.signature")
      .expect(401);
    expect(lookup).not.toHaveBeenCalled();
  });
  it("rejects disabled identities and expired users", () => {
    expect(eligible({ active: false, expiresAt: null })).toBe(false);
    expect(eligible({ active: true, expiresAt: new Date(0) })).toBe(false);
  });
  it("maps verified bearer credentials to the registered principal", async () => {
    const { http, registered } = fixture();
    await http
      .get("/api/auth/me")
      .set("Authorization", "Bearer " + access)
      .expect(200, registered);
  });
});
describe("evaluation credentials and ownership", () => {
  it.each(["", "Bearer", "Basic sample", "Bearer two words", "Bearer tg_eval_fake"])(
    "rejects malformed credentials %s",
    async (value) => {
      const req = fixture().http.get("/api/profile");
      if (value) req.set("Authorization", value);
      await req.expect(401);
    },
  );
  it("stores only a digest, permits reuse, then rejects expiry and revocation", async () => {
    const { http, tokens, mint } = fixture();
    const token = await mint();
    expect(opaque.test(token)).toBe(true);
    expect(tokens.has(token)).toBe(false);
    const row = tokens.get(digest(token));
    if (!row) throw Error("digest missing");
    const get = () => http.get("/api/auth/me").set("Authorization", "Bearer " + token);
    await get().expect(200);
    await get().expect(200);
    row.expiresAt = new Date(0);
    await get().expect(401);
    row.expiresAt = new Date(Date.now() + 10000);
    await http
      .post("/api/auth/logout")
      .set("Authorization", "Bearer " + token)
      .expect(204);
    await get().expect(401);
    await http
      .get("/api/auth/me")
      .set("Authorization", "Bearer " + newToken())
      .expect(401);
  });
  it("creates separate identities, refuses forged ownership and keeps B unchanged", async () => {
    const { http, mint, registered } = fixture();
    const a = await mint(),
      b = await mint();
    expect(a === b).toBe(false);
    const profile = (v: string) => http.get("/api/profile").set("Authorization", "Bearer " + v);
    const first = (await profile(a).expect(200)).body;
    const other = (await profile(b).expect(200)).body;
    expect(first.id).not.toBe(other.id);
    expect(first.id).not.toBe(registered.id);
    expect(first).toMatchObject({ budget: 500, allergens: ["peanut"] });
    await http
      .patch("/api/profile")
      .set("Authorization", "Bearer " + a)
      .send({ userId: other.id, budget: 1 })
      .expect(400);
    await http
      .patch("/api/profile")
      .set("Authorization", "Bearer " + a)
      .send({ budget: 400 })
      .expect(200);
    expect((await profile(a)).body.budget).toBe(400);
    await profile(b).expect(200, other);
    await http
      .get("/api/profile?userId=" + other.id)
      .set("Authorization", "Bearer " + a)
      .expect(200)
      .expect((r) => {
        expect(r.body.id).toBe(first.id);
      });
  });
  it("limits authentication and minting separately", async () => {
    const { http } = fixture();
    for (const [path, n] of [
      ["auth/login", 30],
      ["eval/token", 120],
    ] as const) {
      for (let i = 0; i < n; i++)
        await http
          .post("/api/" + path)
          .set("Origin", origin)
          .send({})
          .expect(400);
      await http
        .post("/api/" + path)
        .set("Origin", origin)
        .send({})
        .expect(429);
    }
  }, 15000);
  it("does not expose database errors", async () => {
    const { http, services } = fixture();
    services.repo.issue = async () => {
      throw new Error("sensitive fixture");
    };
    const result = await http.post("/api/eval/token").send(input).expect(500);
    expect(result.text).not.toContain("sensitive");
  });
});
describe("shared profile contracts", () => {
  it.each(preferences)("supports %s", (diet) =>
    expect(evaluationSchema.parse({ ...input, diet }).diet).toBe(diet),
  );
  it.each(cities)("has a simulated point for %s", (city) => expect(centres[city]).toHaveLength(2));
  it("normalizes and deduplicates known aliases", () => {
    expect(
      patchSchema.parse({ allergens: ["Peanuts", "groundnut", "milk", "eggs", "tree nuts"] })
        .allergens,
    ).toEqual(["peanut", "dairy", "egg", "tree_nut"]);
  });
  it.each([
    { diet: "egg" },
    { city: "Jaipur" },
    { budget: 0 },
    { budget: 1.1 },
    { budget: "5" },
    { budget: 1000001 },
    { allergens: ["sesame"] },
    { allergens: null },
  ])("rejects %o", (fields) => {
    expect(evaluationSchema.safeParse({ ...input, ...fields }).success).toBe(false);
    expect(patchSchema.safeParse(fields).success).toBe(false);
  });
  it.each([
    {},
    { displayName: " " },
    { userId: "x" },
    { supabaseId: "x" },
    { id: "x" },
    { kind: "evaluation" },
    { digest: "x" },
    { active: true },
    { complete: true },
    { address: { label: "Home", text: "Test", lat: 91, lng: 2 } },
    { address: { label: "Home", text: "Test", lat: 0, lng: -181 } },
  ])("refuses invalid or immutable fields %o", (value) =>
    expect(patchSchema.safeParse(value).success).toBe(false),
  );
  it("accepts complete delivery fields and diet updates", () => {
    expect(
      patchSchema.safeParse({
        diet: "jain",
        displayName: "Test",
        address: { label: "Home", text: "Test", lat: 1, lng: 2 },
      }).success,
    ).toBe(true);
  });
});

describe("browser profile session with simulated HTTP", () => {
  it("retries once through refresh and sends the update with cookies", async () => {
    const { profile } = await import("../apps/web/src/lib/account.js");
    const result = {
      id: randomUUID(),
      kind: "registered",
      displayName: null,
      city: null,
      diet: "jain",
      budget: 600,
      allergens: ["egg"],
      address: null,
      complete: false,
    };
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ id: result.id, kind: result.kind }))
      .mockResolvedValueOnce(Response.json(result));
    vi.stubGlobal("fetch", send);
    try {
      const update = { budget: 600 };
      expect(await profile(update)).toEqual(result);
      expect(
        send.mock.calls.map(([url, options]) => [
          new URL(String(url)).pathname,
          options?.method,
          options?.credentials,
          options?.body,
        ]),
      ).toEqual([
        ["/api/profile", "PATCH", "include", JSON.stringify(update)],
        ["/api/auth/refresh", "POST", "include", undefined],
        ["/api/profile", "PATCH", "include", JSON.stringify(update)],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("stops after an expired refresh instead of looping", async () => {
    const { profile } = await import("../apps/web/src/lib/account.js");
    const send = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", send);
    try {
      await expect(profile()).rejects.toMatchObject({ status: 401 });
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
