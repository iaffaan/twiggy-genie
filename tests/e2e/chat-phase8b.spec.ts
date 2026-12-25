import { expect, test, type Page } from "@playwright/test";

const API_BASE = "http://localhost:4000";
const CONV_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";

const MOCK_PROFILE = {
  id: "44444444-4444-4444-8444-444444444444",
  kind: "registered",
  displayName: "E2E Tester",
  city: "Bengaluru",
  diet: "veg",
  allergens: ["dairy", "peanut"],
  budget: 650,
  complete: true,
  address: {
    label: "Home",
    text: "12 MG Road, Bengaluru",
    city: "Bengaluru",
    lat: 12.9716,
    lng: 77.5946,
    simulated: false,
  },
};

function makeCart(total: number, qty: number, version = 3) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    version,
    restaurant: { id: "R085", name: "Sweet Corner 85", isOpen: true },
    items: [
      {
        dishId: "D2114",
        name: "Mysore Masala Dosa",
        quantity: qty,
        unitPrice: 272,
        subtotal: total,
        vegType: "veg",
        jainFriendly: false,
        spiceLevel: 4,
        allergens: [],
        eligible: true,
        reasons: [],
      },
    ],
    itemCount: qty,
    subtotal: total,
    deliveryFee: 0,
    total,
    etaMinutes: 20,
    defaultBudget: 650,
    explicitBudget: qty === 1 ? 300 : null,
    excludedAllergens: ["dairy", "peanut"],
    exceedsDefaultBudget: total > 650,
    exceedsExplicitBudget: false,
    requiresHighValueApproval: total > 2000,
    checkoutEligible: true,
    warnings: [],
  };
}

function makePreview(total: number, qty: number, expiresAt: string) {
  return {
    cartVersion: 3,
    restaurantId: "R085",
    restaurantName: "Sweet Corner 85",
    items: [
      {
        dishId: "D2114",
        name: "Mysore Masala Dosa",
        quantity: qty,
        unitPrice: 272,
        subtotal: total,
      },
    ],
    subtotal: total,
    deliveryFee: 0,
    total,
    etaMinutes: 20,
    requiresHighValueApproval: total > 2000,
    expiresAt,
    warnings: [],
    status: "pending",
  };
}

async function setupCommonMocks(
  page: Page,
  opts: {
    cartTotal?: number;
    cartQty?: number;
    pendingCheckout?: ReturnType<typeof makePreview> | null;
    streamHandler?: (body: { message: string }) => {
      status?: number;
      body: string;
    };
    ordersPlacedCounter?: { count: number };
    approvalsStatus?: "NONE" | "PENDING";
  } = {},
) {
  const cartTotal = opts.cartTotal ?? 272;
  const cartQty = opts.cartQty ?? 1;
  const cartRefreshCounter = { count: 0 };
  const streamCounter = { count: 0 };

  await page.route(`${API_BASE}/api/profile`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_PROFILE),
    }),
  );
  await page.route(`${API_BASE}/api/cart`, (route) => {
    cartRefreshCounter.count += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(makeCart(cartTotal, cartQty)),
    });
  });
  await page.route(`${API_BASE}/api/orders`, (route) => {
    if (opts.ordersPlacedCounter) opts.ordersPlacedCounter.count += 1;
    return route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "BLOCKED", message: "No live orders in E2E." } }),
    });
  });
  await page.route(`${API_BASE}/api/agent/conversations?limit=30`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: CONV_ID,
            title: "Spicy dinner search",
            messageCount: 2,
            createdAt: "2026-12-25T10:00:00.000Z",
            updatedAt: "2026-12-25T10:05:00.000Z",
            persistence: "postgres",
          },
        ],
      }),
    }),
  );
  await page.route(`${API_BASE}/api/agent/conversations/${CONV_ID}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: CONV_ID,
        title: "Spicy dinner search",
        messages: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            role: "user",
            content: "Spicy veg under 300",
            sequence: 1,
            createdAt: "2026-12-25T10:00:00.000Z",
          },
          {
            id: "66666666-6666-4666-8666-666666666666",
            role: "assistant",
            content:
              "1. **Sweet Corner 85** (`D2114`) — ₹272\n   - Supplied allergen info mein koi allergens list nahi; cross-contact rule out nahi kiya ja sakta.",
            sequence: 2,
            createdAt: "2026-12-25T10:00:05.000Z",
          },
        ],
        pendingCheckout: opts.pendingCheckout ?? null,
        pendingCancellation: null,
        recommendations: [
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
        lastOrderId: ORDER_ID,
        createdAt: "2026-12-25T10:00:00.000Z",
        updatedAt: "2026-12-25T10:05:00.000Z",
        persistence: "postgres",
      }),
    }),
  );
  await page.route(`${API_BASE}/api/agent/chat/stream`, (route) => {
    streamCounter.count += 1;
    const body = route.request().postDataJSON() as { message: string };
    if (opts.streamHandler) {
      const res = opts.streamHandler(body);
      return route.fulfill({
        status: res.status ?? 200,
        contentType: "text/event-stream; charset=utf-8",
        body: res.body,
      });
    }
    const sse =
      [
        `data: ${JSON.stringify({ type: "conversation", conversationId: CONV_ID, persistence: "postgres" })}`,
        `data: ${JSON.stringify({ type: "tool_started", tool: "view_cart", label: "Viewing your cart..." })}`,
        `data: ${JSON.stringify({ type: "tool_completed", tool: "view_cart", durationMs: 50, summary: "Cart v3, INR 272." })}`,
        `data: ${JSON.stringify({ type: "text_delta", delta: "Done: " })}`,
        `data: ${JSON.stringify({ type: "text_delta", delta: body.message })}`,
        `data: ${JSON.stringify({ type: "done", conversationId: CONV_ID, reply: `Done: ${body.message}` })}`,
      ].join("\n\n") + "\n\n";
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: sse,
    });
  });
  await page.route(`${API_BASE}/api/orders/approvals/pending`, (route) => {
    if (opts.approvalsStatus === "PENDING") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "PENDING",
          previewId: "77777777-7777-4777-8777-777777777777",
          cartVersion: 3,
          restaurant: { id: "R085", name: "Sweet Corner 85" },
          delivery: { city: "Bengaluru", label: "Home", simulated: false },
          items: [
            {
              dishId: "D2114",
              name: "Mysore Masala Dosa",
              quantity: 8,
              unitPrice: 272,
              subtotal: 2176,
              vegType: "veg",
              jainFriendly: false,
              spiceLevel: 4,
              prepMinutes: 15,
              allergens: [],
              eligible: true,
              reasons: [],
            },
          ],
          warnings: [],
          subtotal: 2176,
          deliveryFee: 0,
          total: 2176,
          etaMinutes: 20,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "NONE" }),
    });
  });

  return { cartRefreshCounter, streamCounter };
}

test.describe("Phase 8B · G1 Web Acceptance Gates", () => {
  test("Gate 1: Keyboard accessibility, Shift+Enter newline, Enter submit & ARIA status", async ({
    page,
  }) => {
    const { streamCounter } = await setupCommonMocks(page);
    await page.goto("/chat");

    await expect(page.getByRole("heading", { name: "Spicy dinner search" })).toBeVisible();
    await expect(page.getByTestId("rec-card-1")).toContainText("01");
    await expect(page.getByTestId("rec-card-2")).toContainText("02");
    await expect(page.getByText("Subtotal (1 item)")).toBeVisible();

    const composer = page.getByLabel("Message Twiggy Genie");
    await composer.focus();
    await expect(composer).toBeFocused();
    await composer.type("Line 1");
    await page.keyboard.press("Shift+Enter");
    await composer.type("Line 2");
    await expect(composer).toHaveValue("Line 1\nLine 2");
    expect(streamCounter.count).toBe(0);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toBeVisible();
    await expect(page.getByText("Done: Line 1")).toBeVisible();
    await expect(page.getByText("Line 2").last()).toBeVisible();
    expect(streamCounter.count).toBe(1);
  });

  test("Gate 2: Mobile viewport (390x844) has no overflow and drawers open/close with Escape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonMocks(page);
    await page.goto("/chat");

    await expect(page.getByRole("heading", { name: "Spicy dinner search" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Open mobile Chats drawer and close with Escape
    await page.getByRole("button", { name: "Open conversations" }).click();
    await expect(page.getByRole("dialog", { name: "Conversations drawer" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Conversations drawer" })).toBeHidden();

    // Open mobile Cart drawer via sticky dark Cart capsule and close with Escape
    await page.getByRole("button", { name: "Open cart drawer" }).click();
    const cartDrawer = page.getByRole("dialog", { name: "Cart drawer" });
    await expect(cartDrawer).toBeVisible();
    await expect(cartDrawer.getByText("Subtotal (1 item)")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cartDrawer).toBeHidden();

    await expect(page.getByLabel("Message Twiggy Genie")).toBeVisible();
  });

  test("Gate 3: Interrupted SSE stream shows recovery state without auto-replay", async ({
    page,
  }) => {
    const { cartRefreshCounter, streamCounter } = await setupCommonMocks(page, {
      streamHandler: () => ({
        status: 200,
        // Drop stream mid-response without `done` or `error` event.
        body: `data: ${JSON.stringify({ type: "conversation", conversationId: CONV_ID, persistence: "postgres" })}\n\ndata: ${JSON.stringify({ type: "text_delta", delta: "Partial chunk..." })}\n\n`,
      }),
    });
    await page.goto("/chat");
    await expect(page.getByRole("heading", { name: "Spicy dinner search" })).toBeVisible();

    const composer = page.getByLabel("Message Twiggy Genie");
    await composer.fill("Make it two.");
    await page.getByRole("button", { name: "Send" }).click();

    await expect(
      page.getByRole("region", { name: "Chat messages" }).getByRole("alert"),
    ).toContainText("No automatic retry was sent");
    expect(streamCounter.count).toBe(1);

    const beforeRefresh = cartRefreshCounter.count;
    await page.getByRole("button", { name: "Refresh cart" }).first().click();
    await expect.poll(() => cartRefreshCounter.count).toBeGreaterThan(beforeRefresh);

    // Manual retry sends exactly one additional turn when explicitly clicked.
    await page.getByRole("button", { name: "Retry message" }).click();
    await expect.poll(() => streamCounter.count).toBe(2);
  });

  test("Gate 4: Negative confirmation clears preview safely and high-value hands off to /approve", async ({
    page,
  }) => {
    const expiresAt = new Date(Date.now() + 300_000).toISOString();
    const ordersPlacedCounter = { count: 0 };

    // 4a. Standard preview <= INR 2,000 -> negative confirmation clears card, cart untouched, 0 orders
    await setupCommonMocks(page, {
      cartTotal: 272,
      cartQty: 1,
      pendingCheckout: makePreview(272, 1, expiresAt),
      ordersPlacedCounter,
      streamHandler: ({ message }) => ({
        body:
          [
            `data: ${JSON.stringify({ type: "conversation", conversationId: CONV_ID, persistence: "postgres" })}`,
            `data: ${JSON.stringify({ type: "text_delta", delta: `Cancelled preview (${message}).` })}`,
            `data: ${JSON.stringify({ type: "done", conversationId: CONV_ID, reply: "Okay, I have cancelled this order preview. No order was placed." })}`,
          ].join("\n\n") + "\n\n",
      }),
    });
    await page.goto("/chat");

    const card = page.getByTestId("checkout-preview-card");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Sweet Corner 85");
    await expect(card).toContainText("IST");
    await expect(card).not.toContainText(expiresAt); // Never display raw UTC ISO
    await expect(card.getByRole("button", { name: "Confirm & place order" })).toBeVisible();

    await card.getByRole("button", { name: "Cancel / Don't order" }).click();
    await expect(card).toBeHidden();
    await expect(page.getByText("Subtotal (1 item)")).toBeVisible();
    expect(ordersPlacedCounter.count).toBe(0);

    // 4b. High-value preview > INR 2,000 -> direct confirm disabled/replaced by /approve handoff
    await page.unrouteAll();
    await setupCommonMocks(page, {
      cartTotal: 2176,
      cartQty: 8,
      pendingCheckout: makePreview(2176, 8, expiresAt),
      approvalsStatus: "PENDING",
      ordersPlacedCounter,
    });
    await page.goto("/chat");

    const hvCard = page.getByTestId("checkout-preview-card");
    await expect(hvCard).toBeVisible();
    await expect(hvCard.getByRole("button", { name: "Confirm & place order" })).toHaveCount(0);
    await expect(hvCard.getByRole("link", { name: "Complete approval at /approve" })).toBeVisible();

    await hvCard.getByRole("link", { name: "Complete approval at /approve" }).click();
    await expect(page).toHaveURL(/\/approve$/);
    await expect(page.getByRole("heading", { name: "Approve high-value order" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to chat" })).toBeVisible();
    expect(ordersPlacedCounter.count).toBe(0);
  });

  test("Gate 5 (Phase 9A): Live order tracking SSE updates, reconnects via Last-Event-ID without duplicates", async ({
    page,
  }) => {
    const ordersPlacedCounter = { count: 0 };
    await setupCommonMocks(page, { ordersPlacedCounter });

    const ev1 = {
      eventId: "88888888-8888-4888-8888-888888888801",
      sequence: 1,
      previousStatus: null,
      status: "PLACED",
      timestamp: "2026-12-25T12:00:00.000Z",
      source: "checkout",
      reason: null,
    };
    const ev3 = {
      eventId: "88888888-8888-4888-8888-888888888803",
      sequence: 3,
      previousStatus: "ACCEPTED",
      status: "PREPARING",
      timestamp: "2026-12-25T12:00:45.000Z",
      source: "simulator",
      reason: null,
    };
    const ev5 = {
      eventId: "88888888-8888-4888-8888-888888888805",
      sequence: 5,
      previousStatus: "OUT_FOR_DELIVERY",
      status: "DELIVERED",
      timestamp: "2026-12-25T12:01:30.000Z",
      source: "simulator",
      reason: null,
    };
    const baseOrder = {
      orderId: ORDER_ID,
      restaurant: { id: "R085", name: "Sweet Corner 85" },
      delivery: { city: "Bengaluru", simulated: true },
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
          prepMinutes: 15,
          allergens: [],
          eligible: true,
          reasons: [],
        },
      ],
      subtotal: 272,
      deliveryFee: 0,
      total: 272,
      etaMinutes: 20,
      status: "PLACED",
      nextStatus: "ACCEPTED",
      simulationAccelerated: true,
      simulatorScheduled: true,
      timestamps: {
        placedAt: ev1.timestamp,
        updatedAt: ev1.timestamp,
        acceptedAt: null,
        preparingAt: null,
        outForDeliveryAt: null,
        deliveredAt: null,
        cancelledAt: null,
      },
      timeline: [ev1],
      cancellationEligible: true,
      cancellationReason: null,
    };

    await page.route(`${API_BASE}/api/orders?page=1&limit=10`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              orderId: ORDER_ID,
              restaurant: { id: "R085", name: "Sweet Corner 85" },
              delivery: { city: "Bengaluru", label: null, simulated: true },
              itemCount: 1,
              subtotal: 272,
              deliveryFee: 0,
              total: 272,
              etaMinutes: 20,
              status: "PLACED",
              placedAt: ev1.timestamp,
              updatedAt: ev1.timestamp,
              deliveredAt: null,
              cancelledAt: null,
              cancellationEligible: true,
              cancellationReason: null,
              simulationAccelerated: true,
            },
          ],
          pagination: { page: 1, limit: 10, total: 1, totalPages: 1, hasNextPage: false },
        }),
      }),
    );

    const seenLastEventIds: Array<string | undefined> = [];
    let attempt = 0;
    await page.route(`${API_BASE}/api/orders/${ORDER_ID}/stream`, (route) => {
      seenLastEventIds.push(route.request().headers()["last-event-id"]);
      attempt += 1;
      if (attempt === 1) {
        // First stream delivers snapshot(seq=1) then drops without terminal event -> triggers reconnect!
        return route.fulfill({
          status: 200,
          contentType: "text/event-stream; charset=utf-8",
          body: `id: 1\nevent: snapshot\ndata: ${JSON.stringify({ type: "snapshot", lastEventId: 1, order: baseOrder })}\n\n`,
        });
      }
      // Second stream catches up missed seq=3 and duplicate seq=1, then terminal DELIVERED!
      const finalOrder = {
        ...baseOrder,
        status: "DELIVERED",
        nextStatus: null,
        cancellationEligible: false,
        timeline: [ev1, ev3, ev5],
      };
      const sse =
        [
          `id: 1\nevent: snapshot\ndata: ${JSON.stringify({ type: "snapshot", lastEventId: 1, order: baseOrder })}`,
          `id: 3\nevent: status_update\ndata: ${JSON.stringify({ type: "status_update", lastEventId: 3, orderId: ORDER_ID, event: ev3, status: "PREPARING", nextStatus: "OUT_FOR_DELIVERY", cancellationEligible: false })}`,
          `id: 5\nevent: terminal\ndata: ${JSON.stringify({ type: "terminal", lastEventId: 5, orderId: ORDER_ID, status: "DELIVERED", order: finalOrder })}`,
        ].join("\n\n") + "\n\n";
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream; charset=utf-8",
        body: sse,
      });
    });

    await page.goto("/chat");
    await page.getByRole("button", { name: "Orders", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Orders and live tracking" });
    await expect(dialog).toBeVisible();

    // After automatic reconnect via Last-Event-ID: 1 -> terminal Delivered with deduplicated timeline
    await expect(dialog.getByTestId("order-connection-pill")).toHaveText("Delivered", {
      timeout: 8000,
    });
    expect(seenLastEventIds[1]).toBe("1");
    const items = dialog.getByTestId("order-timeline").locator("li");
    await expect(items).toHaveCount(3);
    await expect(dialog.getByTestId("order-timeline")).toContainText("IST");
    expect(ordersPlacedCounter.count).toBe(0);
  });

  test("Gate 6 (Phase 9B): View preference memory on /profile, reset via confirmation UI, and preserve profile safety", async ({
    page,
  }) => {
    const ordersPlacedCounter = { count: 0 };
    await setupCommonMocks(page, { ordersPlacedCounter });

    let resetCalled = false;
    await page.route(`${API_BASE}/api/preferences/memory`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          resetCalled
            ? {
                hasMemory: false,
                basedOnOrders: 0,
                lastResetAt: "2026-12-25T17:30:00.000Z",
                safetyPrecedence: "hard_constraints_always_override",
                favoriteCuisines: [],
                preferredSpiceLevel: null,
                spiceSampleCount: 0,
                frequentRestaurants: [],
                frequentDishes: [],
                typicalBudget: null,
              }
            : {
                hasMemory: true,
                basedOnOrders: 2,
                lastResetAt: null,
                safetyPrecedence: "hard_constraints_always_override",
                favoriteCuisines: [{ cuisine: "South Indian", orderCount: 2 }],
                preferredSpiceLevel: 4,
                spiceSampleCount: 3,
                frequentRestaurants: [
                  {
                    id: "R085",
                    name: "Sweet Corner 85",
                    cuisine: "South Indian",
                    orderCount: 2,
                    lastOrderedAt: "2026-12-25T12:00:00.000Z",
                  },
                ],
                frequentDishes: [
                  {
                    id: "D2114",
                    name: "Mysore Masala Dosa",
                    restaurantId: "R085",
                    restaurantName: "Sweet Corner 85",
                    orderCount: 3,
                    unitPrice: 272,
                  },
                ],
                typicalBudget: {
                  medianTotal: 280,
                  averageTotal: 280,
                  minTotal: 272,
                  maxTotal: 288,
                  sampleOrders: 2,
                },
              },
        ),
      }),
    );

    await page.route(`${API_BASE}/api/preferences/reset`, (route) => {
      resetCalled = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          resetAt: "2026-12-25T17:30:00.000Z",
          cleared: true,
          preserved: { profileSafety: true, orderHistory: true },
          memory: {
            hasMemory: false,
            basedOnOrders: 0,
            lastResetAt: "2026-12-25T17:30:00.000Z",
            safetyPrecedence: "hard_constraints_always_override",
            favoriteCuisines: [],
            preferredSpiceLevel: null,
            spiceSampleCount: 0,
            frequentRestaurants: [],
            frequentDishes: [],
            typicalBudget: null,
          },
        }),
      });
    });

    await page.goto("/profile");
    await expect(page.getByRole("heading", { name: "Taste & Preference Memory" })).toBeVisible();
    await expect(page.getByTestId("memory-populated")).toContainText("South Indian");
    await expect(page.getByTestId("memory-populated")).toContainText("Spice ~4/5");
    await expect(page.getByTestId("memory-populated")).toContainText("Sweet Corner 85");
    await expect(page.getByText(/always take priority/i)).toBeVisible();

    // Open inline confirmation dialog & reset
    await page.getByRole("button", { name: "Reset preference memory" }).click();
    const confirmDialog = page.getByRole("alertdialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Confirm reset" }).click();

    expect(resetCalled).toBe(true);
    await expect(page.getByTestId("memory-empty")).toBeVisible();
    await expect(page.getByText("No learned preferences yet")).toBeVisible();

    // Core profile safety settings remain completely untouched
    await expect(page.getByText("Bengaluru", { exact: true })).toBeVisible();
    await expect(page.getByText("dairy", { exact: true })).toBeVisible();
    await expect(page.getByText("peanut", { exact: true })).toBeVisible();
    expect(ordersPlacedCounter.count).toBe(0);
  });
});
