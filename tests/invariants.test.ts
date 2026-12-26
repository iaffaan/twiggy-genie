import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  cityCentres,
  cuisinesSchema,
  discoveryResponseSchema,
  isServiceableCityLocation,
  restaurantsSchema,
  type Identity,
  type Profile,
} from "@twiggy/shared";
import { CartError, SearchError, catalogue, type Candidate } from "@twiggy/commerce";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { digest, newToken, usable } from "../apps/server/src/auth/tokens.js";
import type { Services } from "../apps/server/src/auth/routes.js";
import { searchInput, searchOutput } from "../apps/server/src/mcp/schemas.js";
import { toolFailure } from "../apps/server/src/mcp/results.js";
import { commerceTools } from "../apps/server/src/mcp/tools.js";
import { GENIE_SYSTEM_INSTRUCTIONS } from "../apps/server/src/agent/prompt.js";
import { readAgentConfig } from "../apps/server/src/agent/config.js";
import { createMemoryConversationStore } from "../apps/server/src/agent/conversations.js";
import {
  AgentServiceError,
  classifyProviderError,
  consumeModelFullStream,
  createAgentService,
  type ModelRunner,
} from "../apps/server/src/agent/service.js";

const puneFixtures: Candidate[] = [
  {
    id: "R023",
    name: "Chaat Point 23",
    city: "Pune",
    cuisine: "Desserts",
    is_open: true,
    open_hours: "09:00-23:00",
    rating: 4.4,
    lat: cityCentres.Pune[0] + 0.01,
    lng: cityCentres.Pune[1] + 0.01,
    dishes: [
      {
        id: "D0556",
        name: "Chocolate Brownie (Large)",
        rating: 4.5,
        price: 151,
        prep_minutes: 15,
        spice_level: 0,
        veg_type: "egg",
        jain_friendly: false,
        allergens: ["egg", "gluten", "dairy"],
      },
      {
        id: "D0559",
        name: "Gulab Jamun",
        rating: 4.2,
        price: 120,
        prep_minutes: 10,
        spice_level: 0,
        veg_type: "veg",
        jain_friendly: true,
        allergens: ["dairy"],
      },
    ],
  },
  {
    id: "R044",
    name: "Copper Spice 44",
    city: "Pune",
    cuisine: "North Indian",
    is_open: true,
    open_hours: "11:00-23:00",
    rating: 4.6,
    lat: cityCentres.Pune[0] - 0.01,
    lng: cityCentres.Pune[1] - 0.01,
    dishes: [
      {
        id: "D1200",
        name: "Paneer Tikka",
        rating: 4.7,
        price: 260,
        prep_minutes: 20,
        spice_level: 4,
        veg_type: "veg",
        jain_friendly: false,
        allergens: ["dairy"],
      },
      {
        id: "D1201",
        name: "Aloo Chaat",
        rating: 4.1,
        price: 140,
        prep_minutes: 12,
        spice_level: 3,
        veg_type: "veg",
        jain_friendly: false,
        allergens: [],
      },
    ],
  },
];

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  const city = overrides.city ?? "Pune";
  const [lat, lng] = cityCentres[city];
  return {
    id: randomUUID(),
    kind: "evaluation",
    displayName: null,
    city,
    diet: "nonveg",
    allergens: [],
    budget: 500,
    complete: true,
    address: { label: null, text: null, city, lat, lng, simulated: true },
    ...overrides,
  };
}

function makeReader(rows: Candidate[]) {
  return async ({
    city,
    rules,
    q,
  }: {
    owner: string;
    city: string;
    q: { openOnly?: boolean; maxPrice?: number; minPrice?: number };
    rules: {
      categories: readonly ("veg" | "egg" | "nonveg")[];
      jain: boolean;
      excluded: Set<string>;
      budget: number;
    };
  }) =>
    rows
      .filter((r) => r.city === city && (!q.openOnly || r.is_open))
      .map((r) => ({
        ...r,
        dishes: r.dishes.filter(
          (d) =>
            rules.categories.includes(d.veg_type) &&
            (!rules.jain || d.jain_friendly) &&
            d.price >= (q.minPrice ?? 0) &&
            d.price <= Math.min(q.maxPrice ?? Infinity, rules.budget) &&
            !d.allergens.some((a) => rules.excluded.has(a)),
        ),
      }));
}

describe("Invariant 1 · Unified discovery search & zero-result constraint diagnostics", () => {
  it("matches discovery by dish name, restaurant name, cuisine, and ID while scoping restaurants/cuisines strictly", async () => {
    const search = catalogue(makeReader(puneFixtures));
    const profile = makeProfile({ city: "Pune", diet: "nonveg", allergens: [], budget: 500 });

    // Dish name substring (even when restaurant name "Chaat Point 23" doesn't contain "brownie")!
    const byDish = discoveryResponseSchema.parse(
      await search(profile, "discovery", { q: "  chocolate   brownie " }),
    );
    expect(byDish.items.map((r) => r.id)).toEqual(["R023"]);
    expect(byDish.items[0]?.representative.id).toBe("D0556");

    // Partial dish token
    const byPartial = discoveryResponseSchema.parse(
      await search(profile, "discovery", { q: "brownie" }),
    );
    expect(byPartial.items.map((r) => r.id)).toEqual(["R023"]);

    // Budget still strictly enforced on dish matches (Chocolate Brownie is INR 151)
    const overBudget = discoveryResponseSchema.parse(
      await search(
        makeProfile({ city: "Pune", diet: "nonveg", allergens: [], budget: 140 }),
        "discovery",
        { q: "brownie" },
      ),
    );
    expect(overBudget.items).toEqual([]);
    expect(overBudget.filterDiagnostics?.existedInCity).toBe(true);
    expect(overBudget.filterDiagnostics?.blockedBy.BUDGET_EXCEEDED).toBe(1);

    // Restaurant name
    const byRest = discoveryResponseSchema.parse(
      await search(profile, "discovery", { q: "copper" }),
    );
    expect(byRest.items.map((r) => r.id)).toEqual(["R044"]);

    // Cuisine match in discovery
    const byCuisine = discoveryResponseSchema.parse(
      await search(profile, "discovery", { q: "desserts" }),
    );
    expect(byCuisine.items.map((r) => r.id)).toEqual(["R023"]);

    // Dish ID match in discovery
    const byDishId = discoveryResponseSchema.parse(
      await search(profile, "discovery", { q: " d0556 " }),
    );
    expect(byDishId.items.map((r) => r.id)).toEqual(["R023"]);

    // `restaurants` resource stays strictly restaurant-level (must NOT match dish name "brownie")!
    const restOnly = restaurantsSchema.parse(
      await search(profile, "restaurants", { q: "brownie" }),
    );
    expect(restOnly.items).toEqual([]);

    // `cuisines` resource stays strictly cuisine-level
    const cuisineOnly = cuisinesSchema.parse(await search(profile, "cuisines", { q: "dessert" }));
    expect(cuisineOnly.items).toEqual(["Desserts"]);
  });

  it("reports structured filterDiagnostics when items exist in city but are filtered out by diet/allergens", async () => {
    const search = catalogue(makeReader(puneFixtures));
    const vegEggFree = makeProfile({
      city: "Pune",
      diet: "veg",
      allergens: ["egg"],
      budget: 500,
    });

    const result = discoveryResponseSchema.parse(
      await search(vegEggFree, "discovery", { q: "brownie" }),
    );
    expect(result.items).toEqual([]);
    expect(result.filterDiagnostics?.existedInCity).toBe(true);
    expect(result.filterDiagnostics?.filteredDishCount).toBe(1);
    expect(result.filterDiagnostics?.blockedBy.DIET_RESTRICTED).toBe(1);
    expect(result.filterDiagnostics?.blockedBy.ALLERGEN_CONFLICT).toBe(1);

    // Truly nonexistent item reports existedInCity: false
    const missing = discoveryResponseSchema.parse(
      await search(vegEggFree, "discovery", { q: "unicorn pizza" }),
    );
    expect(missing.items).toEqual([]);
    expect(missing.filterDiagnostics?.existedInCity).toBe(false);
    expect(missing.filterDiagnostics?.filteredDishCount).toBe(0);
  });
});

describe("Invariant 2 · Atomic profile city & delivery location sync", () => {
  it("syncs address.city and coords when switching Mumbai -> Pune and allows immediate discovery without passing city", async () => {
    const userId = randomUUID();
    const token = newToken();
    const tokens = new Map([
      [digest(token), { id: userId, expiresAt: new Date(Date.now() + 60000), revokedAt: null }],
    ]);
    let stored: Profile = makeProfile({
      id: userId,
      city: "Mumbai",
      diet: "veg",
      allergens: [],
      budget: 500,
    });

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
        evaluation: async (hash): Promise<Identity | null> => {
          const row = tokens.get(hash);
          return row && usable(row) ? { id: row.id, kind: "evaluation" } : null;
        },
        revoke: async () => {},
        profile: async (who, patch) => {
          if (who.id !== userId) return null;
          if (!patch) return stored;
          const nextCity = patch.city ?? stored.city;
          if (
            patch.address &&
            nextCity &&
            !isServiceableCityLocation(nextCity, patch.address, 50)
          ) {
            return "unserviceable";
          }
          const nextAddress =
            patch.address && nextCity
              ? { ...patch.address, city: nextCity, simulated: false }
              : patch.city && stored.address?.simulated
                ? {
                    label: null,
                    text: null,
                    city: patch.city,
                    lat: cityCentres[patch.city][0],
                    lng: cityCentres[patch.city][1],
                    simulated: true,
                  }
                : stored.address;
          stored = {
            ...stored,
            ...(patch.city ? { city: patch.city } : {}),
            ...(patch.diet ? { diet: patch.diet } : {}),
            ...(patch.budget ? { budget: patch.budget } : {}),
            address: nextAddress,
          };
          return stored;
        },
      },
    };

    const app = createApp(
      parseEnv({}),
      async () => true,
      services,
      catalogue(makeReader(puneFixtures)),
    );

    // Switch city Mumbai -> Pune without passing address explicitly.
    const switched = await request(app)
      .patch("/api/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ city: "Pune" })
      .expect(200);
    expect(switched.body.city).toBe("Pune");
    expect(switched.body.address.city).toBe("Pune");
    expect([switched.body.address.lat, switched.body.address.lng]).toEqual(cityCentres.Pune);

    // Immediate search without passing `city` explicitly succeeds with zero mismatch errors!
    const dishesRes = await request(app)
      .get("/api/dishes?q=paneer")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(dishesRes.body.items.map((d: { id: string }) => d.id)).toEqual(["D1200"]);
  });
});

describe("Invariant 3 · search_restaurants optional city, LOCATION_UNAVAILABLE guidance & fresh profile context", () => {
  it("keeps city optional on searchInput and instructs the model not to guess it", () => {
    expect(searchInput.safeParse({ q: "brownie" }).success).toBe(true);
    expect(searchInput.shape.city.isOptional()).toBe(true);
    const desc = searchInput.shape.city.unwrap().description ?? "";
    expect(desc).toContain("Omit this field unless the user explicitly names a city");
    expect(desc).toContain("Do not guess or infer a city");
  });

  it("succeeds with city omitted on a Pune profile and returns actionable mismatch guidance + non-PII log on mismatched city", async () => {
    const puneProfile = makeProfile({ city: "Pune", diet: "nonveg", allergens: [], budget: 500 });
    const handlers = new Map<
      string,
      (
        args: Record<string, unknown>,
        ctx: { mcpReq: { signal: AbortSignal } },
      ) => Promise<{
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
        content: Array<{ type: "text"; text: string }>;
      }>
    >();
    const fakeServer = {
      registerTool(
        name: string,
        _meta: unknown,
        handler: (
          args: Record<string, unknown>,
          ctx: { mcpReq: { signal: AbortSignal } },
        ) => Promise<{
          isError?: boolean;
          structuredContent?: Record<string, unknown>;
          content: Array<{ type: "text"; text: string }>;
        }>,
      ) {
        handlers.set(name, handler);
      },
    };
    const register = commerceTools(catalogue(makeReader(puneFixtures)));
    register(fakeServer as never, {
      user: { id: puneProfile.id, kind: "evaluation" },
      requestId: randomUUID(),
      signal: new AbortController().signal,
      loadProfile: async () => puneProfile,
    });
    const searchHandler = handlers.get("search_restaurants");
    expect(searchHandler).toBeDefined();

    // (a) Omitting city automatically uses profile.city (Pune) and finds Chocolate Brownie.
    const ok = await searchHandler!(
      { q: "brownie" },
      { mcpReq: { signal: new AbortController().signal } },
    );
    expect(ok.isError).toBeUndefined();
    const okParsed = searchOutput.parse(ok.structuredContent);
    expect(okParsed.items.map((r) => r.id)).toEqual(["R023"]);

    // (b) Explicit mismatched city ("Mumbai" on Pune profile) still rejects with LOCATION_UNAVAILABLE
    //     and returns actionable mismatch wording + non-PII diagnostic log (no address/coordinates/userId).
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const mismatch = await searchHandler!(
        { q: "brownie", city: "Mumbai" },
        { mcpReq: { signal: new AbortController().signal } },
      );
      expect(mismatch.isError).toBe(true);
      const errorPayload = JSON.parse(mismatch.content[1]!.text) as {
        code: string;
        message: string;
      };
      expect(errorPayload.code).toBe("LOCATION_UNAVAILABLE");
      expect(errorPayload.message).not.toBe("Check your delivery city.");
      expect(errorPayload.message).toContain(
        "Requested city does not match the saved delivery city",
      );
      expect(errorPayload.message).toContain("Omit city to search the saved delivery city");
      expect(errorPayload.message).toContain("/profile");

      const logged = warnSpy.mock.calls.map(
        ([line]) => JSON.parse(String(line)) as Record<string, unknown>,
      );
      expect(logged).toContainEqual({
        event: "mcp_tool_error",
        toolName: "search_restaurants",
        errorCode: "LOCATION_UNAVAILABLE",
        hasExplicitCityArg: true,
      });
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("loads fresh profile.city into every agent turn and carries explicit city-omission instructions", async () => {
    expect(GENIE_SYSTEM_INSTRUCTIONS).toContain("OMIT the city parameter");
    expect(GENIE_SYSTEM_INSTRUCTIONS).toContain("LOCATION_UNAVAILABLE");
    expect(GENIE_SYSTEM_INSTRUCTIONS).toContain("Aap kis city mein hain?");

    const user: Identity = { id: randomUUID(), kind: "evaluation" };
    let currentCity: Profile["city"] = "Mumbai";
    const capturedMessages: string[] = [];
    const runModel: ModelRunner = async ({ messages }) => {
      capturedMessages.push(messages.at(-1)?.content ?? "");
      return {
        text: "Ok",
        stepsCount: 1,
        ttftMs: null,
        usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
      };
    };
    const service = createAgentService(
      readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-key" }, 4000),
      {
        conversations: createMemoryConversationStore(),
        loadProfile: async () => makeProfile({ id: user.id, city: currentCity }),
        connectMcp: async () => ({
          protocolVersion: "2025-11-25",
          tools: [],
          callTool: async () => ({
            ok: true,
            text: "",
            structuredContent: null,
            errorCode: null,
            errorMessage: null,
            details: null,
            durationMs: 0,
          }),
          close: async () => {},
        }),
        runModel,
      },
    );

    const evalBearer = newToken();
    const first = await service.chat({
      user,
      evaluationBearer: evalBearer,
      request: { message: "Brownie jaisa kuch hai?", history: [] },
    });
    expect(capturedMessages[0]).toContain("city=Mumbai");
    expect(capturedMessages[0]).toContain("Omit city on search_restaurants/get_menu");

    // Flip persisted city between turns in the same conversation: must reflect Pune immediately (no stale cache).
    currentCity = "Pune";
    await service.chat({
      user,
      evaluationBearer: evalBearer,
      request: {
        conversationId: first.conversationId,
        message: "Ab brownie dikhao",
        history: [],
      },
    });
    expect(capturedMessages[1]).toContain("city=Pune");
    expect(capturedMessages[1]).not.toContain("city=Mumbai");
  });
});

describe("Invariant 4 · Provider error classification, stream errors & LOCATION_UNAVAILABLE scoping", () => {
  it("classifies 429 / RESOURCE_EXHAUSTED as AI_RATE_LIMITED (429) and logs sanitized non-PII diagnostics", async () => {
    const syntheticApiKey = "AIza" + "1234567890abcdefghijklmnop";
    const providerErr = Object.assign(
      new Error(
        `Request failed for user@example.com with Bearer secret_tok_999 and key=${syntheticApiKey} RESOURCE_EXHAUSTED ${"x".repeat(220)}`,
      ),
      {
        name: "APICallError",
        statusCode: 429,
        responseBody: JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED" } }),
      },
    );

    const classified = classifyProviderError(providerErr);
    expect(classified.isRateLimited).toBe(true);
    expect(classified.errorName).toBe("APICallError");
    expect(classified.httpStatus).toBe(429);
    expect(classified.providerCode).toBe("RESOURCE_EXHAUSTED");
    expect(classified.errorMessage).not.toContain(syntheticApiKey);
    expect(classified.errorMessage).not.toContain("secret_tok_999");
    expect(classified.errorMessage).not.toContain("user@example.com");
    expect(classified.errorMessage.length).toBeLessThanOrEqual(180);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const user: Identity = { id: randomUUID(), kind: "evaluation" };
      const service = createAgentService(
        readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-key" }, 4000),
        {
          conversations: createMemoryConversationStore(),
          connectMcp: async () => ({
            protocolVersion: "2025-11-25",
            tools: [],
            callTool: async () => ({
              ok: true,
              text: "",
              structuredContent: null,
              errorCode: null,
              errorMessage: null,
              details: null,
              durationMs: 0,
            }),
            close: async () => {},
          }),
          runModel: async () => {
            throw providerErr;
          },
        },
      );
      await expect(
        service.chat({
          user,
          evaluationBearer: newToken(),
          request: { message: "brownie milegi?", history: [] },
        }),
      ).rejects.toMatchObject<Partial<AgentServiceError>>({
        status: 429,
        code: "AI_RATE_LIMITED",
      });

      const logged = infoSpy.mock.calls
        .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
        .find((entry) => entry.event === "agent_turn" && entry.status === "error");
      expect(logged).toBeDefined();
      expect(logged?.code).toBe("AI_RATE_LIMITED");
      expect(logged?.errorName).toBe("APICallError");
      expect(logged?.httpStatus).toBe(429);
      expect(logged?.providerCode).toBe("RESOURCE_EXHAUSTED");
      expect(String(logged?.errorMessage ?? "")).not.toContain(syntheticApiKey);
      expect(String(logged?.errorMessage ?? "")).not.toContain("secret_tok_999");
      expect(String(logged?.errorMessage ?? "")).not.toContain("user@example.com");
    } finally {
      infoSpy.mockRestore();
    }
  });

  it("throws on part.type === 'error' inside consumeModelFullStream instead of dropping it silently", async () => {
    const deltas: string[] = [];
    async function* fakeStream() {
      yield { type: "text-delta", text: "Checking " };
      yield { type: "error", error: new Error("RESOURCE_EXHAUSTED stream error") };
    }
    await expect(consumeModelFullStream(fakeStream(), (d) => deltas.push(d))).rejects.toThrow(
      "RESOURCE_EXHAUSTED stream error",
    );
    expect(deltas).toEqual(["Checking "]);
  });

  it("scopes LOCATION_UNAVAILABLE wording strictly to SearchError while keeping address wording for CartError", () => {
    const searchFailure = toolFailure(new SearchError(422, "LOCATION_UNAVAILABLE", "mismatch"));
    const searchInfo = JSON.parse(searchFailure.content[1]!.text) as {
      code: string;
      message: string;
    };
    expect(searchInfo.code).toBe("LOCATION_UNAVAILABLE");
    expect(searchInfo.message).toContain("Omit city to search the saved delivery city");
    expect(searchInfo.message).toContain("/profile");

    const cartFailure = toolFailure(new CartError(422, "LOCATION_UNAVAILABLE", "out of range"));
    const cartInfo = JSON.parse(cartFailure.content[1]!.text) as {
      code: string;
      message: string;
    };
    expect(cartInfo.code).toBe("LOCATION_UNAVAILABLE");
    expect(cartInfo.message).not.toContain("Omit city");
    expect(cartInfo.message).toContain("saved delivery address");
  });

  it("logs a non-PII warning when the 2000ms loadProfile fail-open timeout trips", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const user: Identity = { id: randomUUID(), kind: "evaluation" };
      const service = createAgentService(
        readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-key" }, 4000),
        {
          conversations: createMemoryConversationStore(),
          loadProfile: () => new Promise(() => {}),
          connectMcp: async () => ({
            protocolVersion: "2025-11-25",
            tools: [],
            callTool: async () => ({
              ok: true,
              text: "",
              structuredContent: null,
              errorCode: null,
              errorMessage: null,
              details: null,
              durationMs: 0,
            }),
            close: async () => {},
          }),
          runModel: async () => ({
            text: "Fallback ok",
            stepsCount: 1,
            ttftMs: null,
            usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 },
          }),
        },
      );
      const res = await service.chat({
        user,
        evaluationBearer: newToken(),
        request: { message: "hi", history: [] },
      });
      expect(res.reply).toBe("Fallback ok");
      expect(
        warnSpy.mock.calls.some(([line]) => {
          const obj = JSON.parse(String(line)) as Record<string, unknown>;
          return obj.event === "agent_profile_load_timeout" && obj.timeoutMs === 2000;
        }),
      ).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("keeps preview_order confirmationId out of agent logs, SSE events, summaries, and model tool results even when present in MCP text", async () => {
    const rawConf = "C".repeat(43);
    const events: unknown[] = [];
    let toolReturnToModel: unknown = null;
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const user: Identity = { id: randomUUID(), kind: "evaluation" };
      const service = createAgentService(
        readAgentConfig({ GOOGLE_GENERATIVE_AI_API_KEY: "test-key" }, 4000),
        {
          conversations: createMemoryConversationStore(),
          connectMcp: async () => ({
            protocolVersion: "2025-11-25",
            tools: [
              {
                name: "preview_order",
                description: "Preview order",
                inputSchema: { type: "object", properties: {} },
                outputSchema: { type: "object", properties: {} },
              },
            ],
            callTool: async () => ({
              ok: true,
              text: `Cart v1 • Chaat Point 23 (R023)\nconfirmationId: ${rawConf} (use only when calling place_order after explicit user consent; never repeat in user-facing text or logs)`,
              structuredContent: {
                confirmationId: rawConf,
                cartVersion: 1,
                restaurant: { id: "R023", name: "Chaat Point 23" },
                items: [
                  {
                    dishId: "D0564",
                    name: "Chocolate Brownie (Special)",
                    quantity: 1,
                    unitPrice: 100,
                    subtotal: 100,
                  },
                ],
                subtotal: 100,
                deliveryFee: 0,
                total: 100,
                etaMinutes: 31,
                expiresAt: new Date(Date.now() + 300000).toISOString(),
                requiresConfirmation: true,
                requiresHighValueApproval: false,
                warnings: [],
              },
              errorCode: null,
              errorMessage: null,
              details: null,
              durationMs: 12,
            }),
            close: async () => {},
          }),
          runModel: async ({ tools }) => {
            const exec = (
              tools.preview_order as unknown as {
                execute: (args: Record<string, unknown>, opts: unknown) => Promise<unknown>;
              }
            ).execute;
            toolReturnToModel = await exec({}, {});
            return {
              text: "Preview ready for INR 100. Reply yes to confirm.",
              stepsCount: 1,
              ttftMs: 5,
              usage: { inputTokens: 10, outputTokens: 8, totalTokens: 18 },
            };
          },
        },
      );

      const res = await service.chatStream(
        {
          user,
          evaluationBearer: newToken(),
          request: { message: "order kar do", history: [] },
        },
        (evt) => events.push(evt),
      );
      expect(JSON.stringify(res)).not.toContain(rawConf);
      expect(JSON.stringify(events)).not.toContain(rawConf);
      expect(JSON.stringify(toolReturnToModel)).not.toContain(rawConf);
      expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(rawConf);
    } finally {
      infoSpy.mockRestore();
    }
  });
});
