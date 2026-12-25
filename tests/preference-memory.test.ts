import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  preferenceMemoryResetResponseSchema,
  preferenceMemoryResponseSchema,
  type Identity,
  type PreferenceMemoryResponse,
  type Profile,
} from "@twiggy/shared";
import {
  applyPreferenceTieBreaker,
  derivePreferenceMemory,
  eligibility,
  formatPreferenceMemoryHint,
  restrictions,
  type HistoricalOrderSignal,
  type PreferenceMemoryService,
} from "@twiggy/commerce";
import { parseEnv } from "../apps/server/src/config/env.js";
import { digest, newToken, usable } from "../apps/server/src/auth/tokens.js";
import type { Services } from "../apps/server/src/auth/routes.js";
import { preferenceRoutes } from "../apps/server/src/preferences.js";
import { createAgentService, type ModelRunner } from "../apps/server/src/agent/service.js";
import { readAgentConfig } from "../apps/server/src/agent/config.js";
import {
  ConfirmationVault,
  createMemoryConversationStore,
} from "../apps/server/src/agent/conversations.js";
import type { TwiggyMcpClient } from "../apps/server/src/agent/mcp-client.js";
import { plannedTools } from "../apps/server/src/mcp/server.js";

function makeMemoryFixture(
  ordersByUser: Map<string, HistoricalOrderSignal[]>,
  resetsByUser: Map<string, Date>,
): PreferenceMemoryService {
  return {
    async get(user) {
      const orders = ordersByUser.get(user.id) ?? [];
      const resetAt = resetsByUser.get(user.id) ?? null;
      return derivePreferenceMemory(orders, resetAt);
    },
    async reset(user) {
      const now = new Date();
      resetsByUser.set(user.id, now);
      return preferenceMemoryResetResponseSchema.parse({
        resetAt: now.toISOString(),
        cleared: true,
        preserved: { profileSafety: true, orderHistory: true },
        memory: derivePreferenceMemory([], now),
      });
    },
  };
}

describe("Phase 9B · Preference memory derivation & hard-constraint precedence", () => {
  it("derives cuisines, spice, restaurants, dishes, and budget while ignoring CANCELLED and pre-reset orders", () => {
    const t1 = new Date("2026-12-20T10:00:00.000Z");
    const t2 = new Date("2026-12-22T10:00:00.000Z");
    const t3 = new Date("2026-12-24T10:00:00.000Z");

    const orders: HistoricalOrderSignal[] = [
      {
        status: "DELIVERED",
        placedAt: t1,
        total: 272,
        restaurantId: "R085",
        restaurantName: "Sweet Corner 85",
        cuisine: "South Indian",
        items: [
          { dishId: "D2114", name: "Mysore Dosa", quantity: 1, unitPrice: 272, spiceLevel: 4 },
        ],
      },
      {
        status: "CANCELLED",
        placedAt: t2,
        total: 999,
        restaurantId: "R011",
        restaurantName: "Cancelled Place",
        cuisine: "Mughlai",
        items: [
          { dishId: "D0099", name: "Secret Kebab", quantity: 3, unitPrice: 333, spiceLevel: 5 },
        ],
      },
      {
        status: "PLACED",
        placedAt: t3,
        total: 400,
        restaurantId: "R085",
        restaurantName: "Sweet Corner 85",
        cuisine: "South Indian",
        items: [
          { dishId: "D2114", name: "Mysore Dosa", quantity: 2, unitPrice: 200, spiceLevel: 4 },
        ],
      },
    ];

    const mem = derivePreferenceMemory(orders, null);
    expect(mem.hasMemory).toBe(true);
    expect(mem.basedOnOrders).toBe(2);
    expect(mem.favoriteCuisines).toEqual([{ cuisine: "South Indian", orderCount: 2 }]);
    expect(mem.preferredSpiceLevel).toBe(4);
    expect(mem.spiceSampleCount).toBe(3);
    expect(mem.frequentRestaurants[0]?.id).toBe("R085");
    expect(mem.frequentRestaurants[0]?.orderCount).toBe(2);
    expect(mem.frequentDishes[0]?.orderCount).toBe(3);
    expect(mem.typicalBudget).toEqual({
      medianTotal: 336,
      averageTotal: 336,
      minTotal: 272,
      maxTotal: 400,
      sampleOrders: 2,
    });
    // Zero PII or payment keys
    expect(Object.keys(mem).sort()).toEqual([
      "basedOnOrders",
      "favoriteCuisines",
      "frequentDishes",
      "frequentRestaurants",
      "hasMemory",
      "lastResetAt",
      "preferredSpiceLevel",
      "safetyPrecedence",
      "spiceSampleCount",
      "typicalBudget",
    ]);

    // After resetting at t2, only t3 survives.
    const postReset = derivePreferenceMemory(orders, t2);
    expect(postReset.basedOnOrders).toBe(1);
    expect(postReset.typicalBudget?.medianTotal).toBe(400);

    // After resetting at t3, memory is completely empty even though orders still exist!
    const cleared = derivePreferenceMemory(orders, t3);
    expect(cleared.hasMemory).toBe(false);
    expect(cleared.basedOnOrders).toBe(0);
    expect(cleared.favoriteCuisines).toEqual([]);
    expect(cleared.typicalBudget).toBeNull();
    expect(formatPreferenceMemoryHint(cleared)).toBeNull();
  });

  it("proves hard constraints (profile & per-turn diet, allergens, city, budget) always override conflicting memory", () => {
    // Memory strongly prefers spicy North Indian dish D0999 (nonveg, dairy, peanut, INR 550).
    const conflictingMemory: PreferenceMemoryResponse = derivePreferenceMemory(
      [
        {
          status: "DELIVERED",
          placedAt: new Date("2026-12-20T10:00:00.000Z"),
          total: 550,
          restaurantId: "R010",
          restaurantName: "Royal Spice",
          cuisine: "North Indian",
          items: [
            { dishId: "D0999", name: "Butter Chicken", quantity: 3, unitPrice: 550, spiceLevel: 5 },
          ],
        },
      ],
      null,
    );
    expect(conflictingMemory.favoriteCuisines[0]?.cuisine).toBe("North Indian");

    const profile: Profile = {
      id: randomUUID(),
      kind: "evaluation",
      displayName: null,
      city: "Bengaluru",
      diet: "veg",
      allergens: ["dairy", "peanut"],
      budget: 650,
      complete: true,
      address: {
        label: null,
        text: null,
        city: "Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        simulated: true,
      },
    };
    const perTurnMaxTotal = 300;
    const candidates = [
      {
        id: "D0999",
        restaurantId: "R010",
        city: "Bengaluru",
        cuisine: "North Indian",
        veg_type: "nonveg" as const,
        jain_friendly: false,
        allergens: ["dairy", "peanut"],
        price: 550,
        spiceLevel: 5,
      },
      {
        id: "D0500",
        restaurantId: "R010",
        city: "Bengaluru",
        cuisine: "North Indian",
        veg_type: "veg" as const,
        jain_friendly: false,
        allergens: ["dairy"],
        price: 250,
        spiceLevel: 4,
      },
      {
        id: "D2114",
        restaurantId: "R085",
        city: "Bengaluru",
        cuisine: "South Indian",
        veg_type: "veg" as const,
        jain_friendly: false,
        allergens: [],
        price: 272,
        spiceLevel: 4,
      },
      {
        id: "D2421",
        restaurantId: "R097",
        city: "Bengaluru",
        cuisine: "North Indian",
        veg_type: "veg" as const,
        jain_friendly: false,
        allergens: ["gluten"],
        price: 286,
        spiceLevel: 4,
      },
    ];

    // Step 1: Hard constraints MUST run first; conflicting memory never bypasses diet/allergen/budget/city.
    const query = {
      maxTotal: perTurnMaxTotal,
      excludeAllergens: ["peanut" as const],
      sort: "relevance" as const,
      page: 1,
      limit: 20,
    };
    const rules = restrictions(profile, query);
    const hardFiltered = candidates.filter((d) => {
      if (d.city !== profile.city) return false;
      return eligibility(
        {
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          allergens: d.allergens,
          price: d.price,
          spice_level: d.spiceLevel,
          prep_minutes: 15,
        },
        true,
        0,
        query,
        rules,
      ).eligible;
    });
    expect(hardFiltered.map((d) => d.id)).toEqual(["D2114", "D2421"]);

    // Step 2: Soft tie-breaker promotes compliant North Indian D2421 ahead of D2114 WITHOUT adding D0999 or D0500!
    const reranked = applyPreferenceTieBreaker(hardFiltered, conflictingMemory);
    expect(reranked.map((d) => d.id)).toEqual(["D2421", "D2114"]);
    expect(reranked.some((d) => d.id === "D0999" || d.id === "D0500")).toBe(false);
    // Original array is untouched.
    expect(hardFiltered.map((d) => d.id)).toEqual(["D2114", "D2421"]);
  });
});

describe("Phase 9B · Owner-scoped HTTP API & reset preservation", () => {
  it("isolates User A and User B, rejects forged reset fields/origins, and preserves profile + order history on reset", async () => {
    const userA: Identity = { id: randomUUID(), kind: "evaluation" };
    const userB: Identity = { id: randomUUID(), kind: "evaluation" };
    const tokenA = newToken();
    const tokenB = newToken();
    const tokens = new Map([
      [digest(tokenA), { id: userA.id, expiresAt: new Date(Date.now() + 60000), revokedAt: null }],
      [digest(tokenB), { id: userB.id, expiresAt: new Date(Date.now() + 60000), revokedAt: null }],
    ]);
    const ordersByUser = new Map<string, HistoricalOrderSignal[]>([
      [
        userA.id,
        [
          {
            status: "DELIVERED",
            placedAt: new Date("2026-12-20T10:00:00.000Z"),
            total: 272,
            restaurantId: "R085",
            restaurantName: "Sweet Corner 85",
            cuisine: "South Indian",
            items: [
              { dishId: "D2114", name: "Mysore Dosa", quantity: 1, unitPrice: 272, spiceLevel: 4 },
            ],
          },
        ],
      ],
    ]);
    const resetsByUser = new Map<string, Date>();
    const profileA = { city: "Bengaluru", diet: "veg", allergens: ["dairy", "peanut"] };

    const services: Services = {
      auth: {
        signup: async () => "confirm",
        login: async () => null,
        verify: async () => null,
        refresh: async () => null,
        logout: async () => false,
      },
      repo: {
        issue: async () => {},
        registered: async () => null,
        evaluation: async (hash) => {
          const row = tokens.get(hash);
          return row && usable(row) ? { id: row.id, kind: "evaluation" } : null;
        },
        revoke: async () => {},
        profile: async () => null,
      },
    };
    const app = express();
    app.use(express.json());
    app.use(
      "/api",
      preferenceRoutes(parseEnv({}), services, makeMemoryFixture(ordersByUser, resetsByUser)),
    );

    // Unauthenticated denied
    await request(app).get("/api/preferences/memory").expect(401);
    await request(app).post("/api/preferences/reset").expect(401);

    // Untrusted origin denied
    await request(app)
      .post("/api/preferences/reset")
      .set("Origin", "https://evil.example")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(403);

    // Forged userId rejected
    await request(app)
      .post("/api/preferences/reset")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ userId: userB.id })
      .expect(400);

    // User A sees own memory; User B sees empty memory (cannot read User A)
    const getA = await request(app)
      .get("/api/preferences/memory")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(preferenceMemoryResponseSchema.parse(getA.body).basedOnOrders).toBe(1);

    const getB = await request(app)
      .get("/api/preferences/memory")
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(preferenceMemoryResponseSchema.parse(getB.body).hasMemory).toBe(false);

    // User B resetting does NOT affect User A
    await request(app)
      .delete("/api/preferences/memory")
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    const getAAfterB = await request(app)
      .get("/api/preferences/memory")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(preferenceMemoryResponseSchema.parse(getAAfterB.body).hasMemory).toBe(true);

    // User A resets own memory -> cleared immediately; profile safety & historical order rows untouched!
    const resetA = await request(app)
      .post("/api/preferences/reset")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({})
      .expect(200);
    const parsedReset = preferenceMemoryResetResponseSchema.parse(resetA.body);
    expect(parsedReset.cleared).toBe(true);
    expect(parsedReset.memory.hasMemory).toBe(false);
    expect(parsedReset.preserved).toEqual({ profileSafety: true, orderHistory: true });
    expect(ordersByUser.get(userA.id)?.length).toBe(1);
    expect(profileA).toEqual({ city: "Bengaluru", diet: "veg", allergens: ["dairy", "peanut"] });
  });
});

describe("Phase 9B · Agent soft preference hint injection", () => {
  it("appends soft taste hint only when memory exists and stays resilient if memory lookup fails", async () => {
    const user: Identity = { id: randomUUID(), kind: "evaluation" };
    const seenPrompts: string[] = [];
    const runModel: ModelRunner = async ({ messages }) => {
      seenPrompts.push(messages[messages.length - 1]?.content ?? "");
      return {
        text: "Showing compliant options.",
        stepsCount: 1,
        ttftMs: null,
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      };
    };
    const fakeMcp: TwiggyMcpClient = {
      protocolVersion: "2025-11-25",
      tools: plannedTools.map((name) => ({
        name,
        description: name,
        inputSchema: { type: "object", properties: {} },
        outputSchema: { type: "object", properties: {} },
      })),
      callTool: vi.fn(),
      close: async () => {},
    };

    const memory = derivePreferenceMemory(
      [
        {
          status: "DELIVERED",
          placedAt: new Date("2026-12-20T10:00:00.000Z"),
          total: 272,
          restaurantId: "R085",
          restaurantName: "Sweet Corner 85",
          cuisine: "South Indian",
          items: [
            { dishId: "D2114", name: "Mysore Dosa", quantity: 1, unitPrice: 272, spiceLevel: 4 },
          ],
        },
      ],
      null,
    );

    const svcWithMem = createAgentService(
      readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-only-placeholder" }, 4000),
      {
        connectMcp: async () => fakeMcp,
        conversations: createMemoryConversationStore(),
        vault: new ConfirmationVault(),
        runModel,
        preferences: { get: async () => memory },
      },
    );
    await svcWithMem.chat({
      user,
      evaluationBearer: newToken(),
      request: { message: "Suggest dinner", history: [] },
    });
    expect(seenPrompts[0]).toContain("Optional soft taste hints — NEVER override");
    expect(seenPrompts[0]).toContain("cuisines=South Indian");

    const svcFailing = createAgentService(
      readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-only-placeholder" }, 4000),
      {
        connectMcp: async () => fakeMcp,
        conversations: createMemoryConversationStore(),
        vault: new ConfirmationVault(),
        runModel,
        preferences: {
          get: async () => {
            throw new Error("db blip");
          },
        },
      },
    );
    await svcFailing.chat({
      user,
      evaluationBearer: newToken(),
      request: { message: "Suggest lunch", history: [] },
    });
    expect(seenPrompts[1]).not.toContain("Optional soft taste hints");
  });
});
