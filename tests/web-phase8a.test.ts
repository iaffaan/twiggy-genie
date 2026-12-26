import { describe, expect, it } from "vitest";
import {
  attachRecommendationsToMessages,
  consumeSseBuffer,
  createInitialStreamTurnState,
  formatRank,
  normalizeCartSnapshot,
  reduceAgentStreamEvent,
  setMessageRecommendations,
  type UiMessage,
} from "../apps/web/src/lib/agent-stream.js";
import {
  parseSafeMarkdown,
  sanitizeMarkdownUrl,
  type SafeInlineNode,
} from "../apps/web/src/lib/markdown-parser.js";
import {
  geolocationErrorMessage,
  getCityCenterPoint,
  resolveProfileCoordinates,
  selectCityLocation,
  SUPPORTED_CITIES,
} from "../apps/web/src/lib/location-picker.js";

function flattenText(nodes: SafeInlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === "text" || n.type === "code") return n.value;
      if (n.type === "link") return n.label;
      return flattenText(n.children);
    })
    .join("");
}

describe("Phase 8A · XSS-hardened Markdown parser", () => {
  it("parses headings, bold/italic, inline code, bullet/ordered lists, and safe links", () => {
    const blocks = parseSafeMarkdown(
      [
        "## Spicy Options",
        "",
        "1. **Mysore Masala Dosa** (`D2114`) — *₹272*",
        "2. Check [approval page](/approve) or [docs](https://example.com/menu)",
        "",
        "- Supplied allergen info mein dairy ya peanut list nahi hai.",
        "- Cross-contact cannot be ruled out.",
      ].join("\n"),
    );

    expect(blocks.map((b) => b.type)).toEqual(["heading", "ol", "ul"]);
    const heading = blocks[0]!;
    expect(heading.type === "heading" && heading.level).toBe(2);
    const ol = blocks[1]!;
    expect(ol.type === "ol" && ol.items.length).toBe(2);
    if (ol.type === "ol") {
      expect(ol.start).toBe(1);
      expect(ol.items[0]!.children.some((n) => n.type === "strong")).toBe(true);
      expect(ol.items[0]!.children.some((n) => n.type === "code" && n.value === "D2114")).toBe(
        true,
      );
      expect(ol.items[0]!.children.some((n) => n.type === "em")).toBe(true);
      const links = ol.items[1]!.children.filter((n) => n.type === "link");
      expect(links).toEqual([
        { type: "link", label: "approval page", href: "/approve" },
        { type: "link", label: "docs", href: "https://example.com/menu" },
      ]);
    }
    const ul = blocks[2]!;
    expect(ul.type === "ul" && ul.items.length).toBe(2);
  });

  it("keeps ordered list numbering continuous across nested bullets and preserves explicit start", () => {
    const interleaved = parseSafeMarkdown(
      [
        "1. **Sweet Corner 85**",
        "   - Dish: Mysore Masala Dosa (`D2114`)",
        "   - Price: ₹272",
        "",
        "2. **Dosa Junction 97**",
        "   - Dish: Chole Bhature (`D2421`)",
        "   - Price: ₹286",
      ].join("\n"),
    );
    expect(interleaved).toHaveLength(1);
    const list = interleaved[0]!;
    expect(list.type).toBe("ol");
    if (list.type === "ol") {
      expect(list.start).toBe(1);
      expect(list.items).toHaveLength(2);
      expect(list.items[0]?.subItems).toHaveLength(2);
      expect(list.items[1]?.subItems).toHaveLength(2);
      expect(flattenText(list.items[0]!.children)).toBe("Sweet Corner 85");
      expect(flattenText(list.items[1]!.children)).toBe("Dosa Junction 97");
    }

    const explicitStart = parseSafeMarkdown("3. Third item\n4. Fourth item");
    expect(explicitStart[0]?.type).toBe("ol");
    if (explicitStart[0]?.type === "ol") {
      expect(explicitStart[0].start).toBe(3);
      expect(explicitStart[0].items).toHaveLength(2);
    }
  });

  it("strictly rejects unsafe URL schemes and keeps raw HTML as harmless text", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "//evil.example/steal",
      "\\\\evil.example\\steal",
    ]) {
      expect(sanitizeMarkdownUrl(bad), bad).toBeNull();
    }
    expect(sanitizeMarkdownUrl("/approve")).toBe("/approve");
    expect(sanitizeMarkdownUrl("https://twiggy.example/ok")).toBe("https://twiggy.example/ok");
    expect(sanitizeMarkdownUrl("http://localhost:3000/profile")).toBe(
      "http://localhost:3000/profile",
    );

    const blocks = parseSafeMarkdown(
      `Click [bad](javascript:alert(1)) <script>alert(1)</script> <img src=x onerror=alert(1)>`,
    );
    expect(blocks).toHaveLength(1);
    const para = blocks[0]!;
    expect(para.type).toBe("paragraph");
    if (para.type === "paragraph") {
      // No link node created for javascript: URL; rendered purely as plain text.
      expect(para.children.some((n) => n.type === "link")).toBe(false);
      expect(flattenText(para.children)).toContain("bad");
      expect(flattenText(para.children)).toContain("<script>alert(1)</script>");
    }
  });
});

describe("Phase 8A · Incremental SSE parser, reducer & rank consistency", () => {
  it("handles chunk-split SSE frames, invalid frames safely, and progressive event transitions", () => {
    const convId = "11111111-1111-4111-8111-111111111111";
    const c1 = consumeSseBuffer(
      "",
      `data: {"type":"conversation","conversationId":"${convId}","persistence":"postgres"}\r\n\r\ndata: {"type":"tool_star`,
    );
    expect(c1.events).toHaveLength(1);
    expect(c1.events[0]?.type).toBe("conversation");
    expect(c1.rest).toContain('{"type":"tool_star');

    const c2 = consumeSseBuffer(
      c1.rest,
      `ted","tool":"search_restaurants","label":"Searching restaurants..."}\n\ndata: {bad json}\n\ndata: {"type":"unknown_type"}\n\ndata: {"type":"text_delta","delta":"Hello "}\n\ndata: {"type":"text_delta","delta":"bhai!"}\n\n`,
    );
    expect(c2.invalidFrames).toBe(2);
    expect(c2.events.map((e) => e.type)).toEqual(["tool_started", "text_delta", "text_delta"]);

    let state = createInitialStreamTurnState();
    for (const ev of [...c1.events, ...c2.events]) {
      state = reduceAgentStreamEvent(state, ev);
    }
    expect(state.conversationId).toBe(convId);
    expect(state.persistence).toBe("postgres");
    expect(state.activeTool).toEqual({
      tool: "search_restaurants",
      label: "Searching restaurants...",
      status: "running",
    });
    expect(state.streamText).toBe("Hello bhai!");
    expect(state.streaming).toBe(true);

    // Recommendations preserve exact 1-based backend rank ("01", "02").
    state = reduceAgentStreamEvent(state, {
      type: "recommendations",
      items: [
        {
          rank: 1,
          restaurantId: "R085",
          restaurantName: "Sweet Corner 85",
          dishId: "D2114",
          dishName: "Mysore Masala Dosa",
          price: 272,
          estimatedTotal: 272,
          etaMinutes: 20,
          vegType: "veg",
          spiceLevel: 4,
          allergens: [],
        },
        {
          rank: 2,
          restaurantId: "R097",
          restaurantName: "Dosa Junction 97",
          dishId: "D2421",
          dishName: "Chole Bhature",
          price: 286,
          estimatedTotal: 286,
          etaMinutes: 26,
          vegType: "veg",
          spiceLevel: 4,
          allergens: ["gluten"],
        },
      ],
    });
    expect(state.recommendations?.map((r) => `${formatRank(r.rank)}:${r.dishId}`)).toEqual([
      "01:D2114",
      "02:D2421",
    ]);
    expect(formatRank(10)).toBe("10");

    state = reduceAgentStreamEvent(state, {
      type: "tool_completed",
      tool: "search_restaurants",
      durationMs: 4100,
      summary: "Found 2 restaurant(s).",
    });
    expect(state.activeTool?.status).toBe("completed");
    expect(state.toolHistory).toHaveLength(1);

    state = reduceAgentStreamEvent(state, {
      type: "done",
      conversationId: convId,
      reply: "Hello bhai! Final grounded reply.",
    });
    expect(state.streaming).toBe(false);
    expect(state.completedReply).toBe("Hello bhai! Final grounded reply.");
  });

  it("transitions to visible error state on SSE error event without hanging and clears activeTool", () => {
    let state = createInitialStreamTurnState();
    state = reduceAgentStreamEvent(state, {
      type: "tool_started",
      tool: "search_restaurants",
      label: "Searching restaurants…",
    });
    expect(state.activeTool?.status).toBe("running");

    state = reduceAgentStreamEvent(state, {
      type: "error",
      code: "AGENT_TIMEOUT",
      message: "The assistant timed out.",
    });
    expect(state.streaming).toBe(false);
    expect(state.activeTool).toBeNull();
    expect(state.error).toEqual({
      code: "AGENT_TIMEOUT",
      message: "The assistant timed out.",
    });
  });

  it("ignores SSE keepalive comment frames without counting them as invalid frames", () => {
    const parsed = consumeSseBuffer(
      "",
      ': keepalive\n\n: keepalive\n\ndata: {"type":"text_delta","delta":"Hi"}\n\n',
    );
    expect(parsed.invalidFrames).toBe(0);
    expect(parsed.rest).toBe("");
    expect(parsed.events).toEqual([{ type: "text_delta", delta: "Hi" }]);
  });
});

describe("Phase 8A · Cart state synchronization", () => {
  it("normalizes both full REST GET /api/cart and compact MCP cart_updated payloads", () => {
    const restCart = normalizeCartSnapshot({
      id: "22222222-2222-4222-8222-222222222222",
      version: 3,
      restaurant: { id: "R085", name: "Sweet Corner 85", isOpen: true },
      items: [
        {
          dishId: "D2114",
          name: "Mysore Masala Dosa",
          quantity: 1,
          unitPrice: 272,
          subtotal: 272,
          vegType: "veg",
          jainFriendly: false,
          spiceLevel: 4,
          allergens: [],
          eligible: true,
          reasons: [],
        },
      ],
      itemCount: 1,
      subtotal: 272,
      deliveryFee: 0,
      total: 272,
      etaMinutes: 20,
      defaultBudget: 650,
      explicitBudget: 300,
      excludedAllergens: ["dairy", "peanut"],
      exceedsDefaultBudget: false,
      exceedsExplicitBudget: false,
      requiresHighValueApproval: false,
      checkoutEligible: true,
      warnings: [{ code: "INFO", message: "Check details." }],
    });
    expect(restCart?.version).toBe(3);
    expect(restCart?.explicitBudget).toBe(300);
    expect(restCart?.warnings[0]?.message).toBe("Check details.");

    // Compact MCP cart_updated omits `id` and `warnings[].message`
    let state = createInitialStreamTurnState();
    state = reduceAgentStreamEvent(state, {
      type: "cart_updated",
      cart: {
        version: 4,
        restaurant: { id: "R085", name: "Sweet Corner 85", isOpen: true },
        items: [
          {
            dishId: "D2114",
            name: "Mysore Masala Dosa",
            quantity: 8,
            unitPrice: 272,
            subtotal: 2176,
            eligible: true,
            reasons: [],
          },
        ],
        itemCount: 8,
        subtotal: 2176,
        deliveryFee: 0,
        total: 2176,
        etaMinutes: 20,
        defaultBudget: 650,
        explicitBudget: null,
        exceedsDefaultBudget: true,
        exceedsExplicitBudget: false,
        requiresHighValueApproval: true,
        checkoutEligible: true,
        warnings: [{ code: "HIGH_VALUE_APPROVAL_REQUIRED" }],
      },
    });
    expect(state.cart?.version).toBe(4);
    expect(state.cart?.total).toBe(2176);
    expect(state.cart?.exceedsDefaultBudget).toBe(true);
    expect(state.cart?.requiresHighValueApproval).toBe(true);
    expect(normalizeCartSnapshot({ bad: true })).toBeNull();
  });

  it("handles checkout preview, high-value approval, order placed, and cancellation events without leaking digests", () => {
    const expiresAt = "2026-12-25T15:00:00.000Z";
    let state = createInitialStreamTurnState();
    state = reduceAgentStreamEvent(state, {
      type: "checkout_preview",
      preview: {
        cartVersion: 3,
        restaurantId: "R085",
        restaurantName: "Sweet Corner 85",
        items: [
          {
            dishId: "D2114",
            name: "Mysore Masala Dosa",
            quantity: 8,
            unitPrice: 272,
            subtotal: 2176,
          },
        ],
        subtotal: 2176,
        deliveryFee: 0,
        total: 2176,
        etaMinutes: 20,
        requiresHighValueApproval: true,
        expiresAt,
        warnings: [],
        status: "pending",
      },
    });
    expect(state.pendingCheckout?.total).toBe(2176);
    expect(JSON.stringify(state.pendingCheckout)).not.toContain("confirmationId");
    expect(JSON.stringify(state.pendingCheckout)).not.toContain("confirmationDigest");

    state = reduceAgentStreamEvent(state, {
      type: "high_value_approval_required",
      approvalUrl: "/approve",
      total: 2176,
      expiresAt,
      allowed: true,
      message: "Approval required on /approve.",
    });
    expect(state.highValueApproval?.approvalUrl).toBe("/approve");

    state = reduceAgentStreamEvent(state, {
      type: "order_placed",
      orderId: "33333333-3333-4333-8333-333333333333",
      status: "PLACED",
      total: 2176,
      etaMinutes: 20,
      placedAt: expiresAt,
    });
    expect(state.pendingCheckout).toBeNull();
    expect(state.highValueApproval).toBeNull();
    expect(state.orderPlaced?.total).toBe(2176);

    state = reduceAgentStreamEvent(state, {
      type: "cancellation_confirmation",
      orderId: "33333333-3333-4333-8333-333333333333",
      status: "PLACED",
      total: 2176,
      expiresAt,
      message: "Confirm cancellation.",
    });
    expect(state.pendingCancellation?.status).toBe("PLACED");

    state = reduceAgentStreamEvent(state, {
      type: "order_cancelled",
      orderId: "33333333-3333-4333-8333-333333333333",
      previousStatus: "PLACED",
      status: "CANCELLED",
      cancelledAt: expiresAt,
      simulated: true,
    });
    expect(state.pendingCancellation).toBeNull();
    expect(state.orderCancelled?.previousStatus).toBe("PLACED");
  });

  it("anchors ranked recommendations beneath their owning assistant message on live SSE and restore", () => {
    const recs = [
      {
        rank: 1,
        restaurantId: "R085",
        restaurantName: "Sweet Corner 85",
        dishId: "D2114",
        dishName: "Mysore Masala Dosa",
        price: 272,
        estimatedTotal: 272,
        etaMinutes: 20,
      },
      {
        rank: 2,
        restaurantId: "R097",
        restaurantName: "Dosa Junction 97",
        dishId: "D2421",
        dishName: "Chole Bhature",
        price: 286,
        estimatedTotal: 286,
        etaMinutes: 26,
      },
    ];

    // Live SSE: turn 1 produces recs; turn 2 is a CART_RESTAURANT_CONFLICT reply that follows BELOW.
    let timeline: UiMessage[] = [
      { id: "u1", role: "user", content: "Spicy veg under 300" },
      { id: "a1", role: "assistant", content: "1. D2114 INR 272\n2. D2421 INR 286" },
    ];
    timeline = setMessageRecommendations(timeline, "a1", recs);
    timeline = [
      ...timeline,
      { id: "u2", role: "user", content: "Add the second one" },
      {
        id: "a2",
        role: "assistant",
        content: "CART_RESTAURANT_CONFLICT: your cart already has items from R085.",
      },
    ];
    expect(timeline.find((m) => m.id === "a1")?.recommendations?.map((r) => r.dishId)).toEqual([
      "D2114",
      "D2421",
    ]);
    expect(timeline.find((m) => m.id === "a2")?.recommendations).toBeUndefined();
    const recOwnerIdx = timeline.findIndex((m) => m.id === "a1");
    const laterTurnIdx = timeline.findIndex((m) => m.id === "a2");
    expect(laterTurnIdx).toBeGreaterThan(recOwnerIdx);

    // Restored history: re-attaches recs to `a1` (which cited D2114/D2421), NOT `a2`.
    const restored = attachRecommendationsToMessages(
      [
        { id: "u1", role: "user", content: "Spicy veg under 300" },
        { id: "a1", role: "assistant", content: "1. D2114 INR 272\n2. D2421 INR 286" },
        { id: "u2", role: "user", content: "Add the second one" },
        { id: "a2", role: "assistant", content: "Cart already has items from another restaurant." },
      ],
      recs,
    );
    expect(restored.find((m) => m.id === "a1")?.recommendations?.map((r) => r.dishId)).toEqual([
      "D2114",
      "D2421",
    ]);
    expect(restored.find((m) => m.id === "a2")?.recommendations).toBeUndefined();
  });
});

describe("Phase 10 · Signup/profile city-center auto-population & geolocation fallback", () => {
  it("populates deterministic city centres without manual lat/lng and falls back gracefully on GPS errors", () => {
    const blr = getCityCenterPoint("Bengaluru");
    expect(blr).not.toBeNull();
    expect(blr?.lat).toBeGreaterThan(12);
    expect(blr?.lng).toBeGreaterThan(77);
    expect(getCityCenterPoint("UnknownCity")).toBeNull();
    expect(getCityCenterPoint("")).toBeNull();

    // City default auto-populates valid coordinates.
    const auto = resolveProfileCoordinates({
      selectedCity: "Mumbai",
      currentCoords: null,
      source: "city_default",
    });
    expect(auto.source).toBe("city_default");
    expect(auto.point).toEqual(getCityCenterPoint("Mumbai"));

    // GPS coordinates are preserved when explicitly granted.
    const gps = resolveProfileCoordinates({
      selectedCity: "Mumbai",
      currentCoords: { lat: 19.076, lng: 72.8777 },
      source: "gps",
    });
    expect(gps).toEqual({ point: { lat: 19.076, lng: 72.8777 }, source: "gps" });

    // Supported cities list matches canonical catalogue cities strictly.
    expect([...SUPPORTED_CITIES].sort()).toEqual([
      "Bengaluru",
      "Chennai",
      "Delhi",
      "Hyderabad",
      "Mumbai",
      "Pune",
    ]);

    // Switching cities resets any prior exact-GPS override back to the new city center.
    const switched = selectCityLocation("Delhi");
    expect(switched.city).toBe("Delhi");
    expect(switched.source).toBe("city_default");
    expect(switched.point).toEqual(getCityCenterPoint("Delhi"));

    // Unsupported or denied geolocation falls back cleanly with customer-safe wording.
    expect(geolocationErrorMessage(1)).toContain("denied");
    expect(geolocationErrorMessage(2)).toContain("selected city center");
    expect(geolocationErrorMessage(3)).toContain("timed out");
    expect(geolocationErrorMessage(undefined)).toContain("unavailable");
  });
});
