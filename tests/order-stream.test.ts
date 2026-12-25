import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { describe, expect, it } from "vitest";
import { CartError, type OrderLifecycleService } from "@twiggy/commerce";
import {
  type Identity,
  type OrderEventView,
  type OrderStatus,
  type OrderTracking,
} from "@twiggy/shared";
import { orderRoutes } from "../apps/server/src/orders.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import type { Services } from "../apps/server/src/auth/routes.js";
import { digest, newToken, usable } from "../apps/server/src/auth/tokens.js";
import {
  consumeOrderSseBuffer,
  createOrderStreamState,
  reduceOrderStreamEvent,
} from "../apps/web/src/lib/order-stream.js";

function makeTracking(
  orderId: string,
  status: OrderStatus,
  timeline: OrderEventView[],
): OrderTracking {
  const nextMap: Partial<Record<OrderStatus, OrderStatus>> = {
    PLACED: "ACCEPTED",
    ACCEPTED: "PREPARING",
    PREPARING: "OUT_FOR_DELIVERY",
    OUT_FOR_DELIVERY: "DELIVERED",
  };
  const now = new Date("2026-12-25T12:00:00.000Z").toISOString();
  return {
    orderId,
    restaurant: { id: "R085", name: "Sweet Corner 85" },
    delivery: {
      city: "Bengaluru",
      label: "SECRET_HOME_LABEL_DO_NOT_LEAK",
      simulated: false,
    },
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
    status,
    nextStatus: nextMap[status] ?? null,
    nextTransitionAt: nextMap[status] ? "2026-12-25T12:00:30.000Z" : null,
    simulationAccelerated: true,
    simulatorScheduled: Boolean(nextMap[status]),
    timestamps: {
      placedAt: now,
      updatedAt: now,
      acceptedAt: timeline.find((e) => e.status === "ACCEPTED")?.timestamp ?? null,
      preparingAt: timeline.find((e) => e.status === "PREPARING")?.timestamp ?? null,
      outForDeliveryAt: timeline.find((e) => e.status === "OUT_FOR_DELIVERY")?.timestamp ?? null,
      deliveredAt: timeline.find((e) => e.status === "DELIVERED")?.timestamp ?? null,
      cancelledAt: timeline.find((e) => e.status === "CANCELLED")?.timestamp ?? null,
    },
    timeline,
    cancellationEligible: status === "PLACED" || status === "ACCEPTED",
    cancellationReason: status === "CANCELLED" ? "Changed mind" : null,
  };
}

function makeEvent(
  sequence: number,
  previousStatus: OrderStatus | null,
  status: OrderStatus,
  source: "checkout" | "simulator" | "user" = "simulator",
): OrderEventView {
  return {
    eventId: randomUUID(),
    sequence,
    previousStatus,
    status,
    timestamp: new Date(Date.parse("2026-12-25T12:00:00.000Z") + sequence * 15_000).toISOString(),
    source,
    reason: status === "CANCELLED" ? "Changed mind" : null,
  };
}

function setupServer(
  ownerA: Identity,
  tokenA: string,
  ownerB: Identity,
  tokenB: string,
  trackFn: (who: Identity, orderId: unknown) => Promise<OrderTracking>,
) {
  const tokens = new Map<string, Identity>([
    [digest(tokenA), ownerA],
    [digest(tokenB), ownerB],
  ]);
  const services: Services = {
    auth: {
      signup: async () => "confirm",
      login: async () => null,
      verify: async () => null,
      refresh: async () => null,
      logout: async () => true,
    },
    repo: {
      issue: async () => {},
      registered: async () => null,
      evaluation: async (hash) => tokens.get(hash) ?? null,
      revoke: async () => {},
      profile: async () => null,
    },
    delegations: {
      issue: async () => {
        throw new Error("unused");
      },
      resolve: async () => null,
      revoke: async () => {},
      revokeAllForUser: async () => 0,
    },
  };
  void usable;
  const lifecycle = {
    listOrders: async () => ({
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    }),
    trackOrder: trackFn,
    cancelOrder: async () => {
      throw new Error("unused");
    },
  } as unknown as OrderLifecycleService;

  const app = express();
  const cfg = parseEnv({});
  app.use(
    "/api",
    orderRoutes(cfg, services, undefined, lifecycle, {
      pollIntervalMs: 25,
      heartbeatIntervalMs: 120,
    }),
  );
  return app;
}

async function start(app: express.Express) {
  const server: Server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("bind failed");
  return {
    base: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("Phase 9A · Owner-scoped Live Order-Tracking SSE (GET /api/orders/:orderId/stream)", () => {
  it("streams snapshot -> incremental updates -> terminal DELIVERED and strips internal fields", async () => {
    const ownerA: Identity = { id: randomUUID(), kind: "evaluation" };
    const ownerB: Identity = { id: randomUUID(), kind: "evaluation" };
    const tokenA = newToken();
    const tokenB = newToken();
    const orderId = randomUUID();

    const stages: Array<{ status: OrderStatus; events: OrderEventView[] }> = [
      { status: "PLACED", events: [makeEvent(1, null, "PLACED", "checkout")] },
      {
        status: "ACCEPTED",
        events: [makeEvent(1, null, "PLACED", "checkout"), makeEvent(2, "PLACED", "ACCEPTED")],
      },
      {
        status: "PREPARING",
        events: [
          makeEvent(1, null, "PLACED", "checkout"),
          makeEvent(2, "PLACED", "ACCEPTED"),
          makeEvent(3, "ACCEPTED", "PREPARING"),
        ],
      },
      {
        status: "OUT_FOR_DELIVERY",
        events: [
          makeEvent(1, null, "PLACED", "checkout"),
          makeEvent(2, "PLACED", "ACCEPTED"),
          makeEvent(3, "ACCEPTED", "PREPARING"),
          makeEvent(4, "PREPARING", "OUT_FOR_DELIVERY"),
        ],
      },
      {
        status: "DELIVERED",
        events: [
          makeEvent(1, null, "PLACED", "checkout"),
          makeEvent(2, "PLACED", "ACCEPTED"),
          makeEvent(3, "ACCEPTED", "PREPARING"),
          makeEvent(4, "PREPARING", "OUT_FOR_DELIVERY"),
          makeEvent(5, "OUT_FOR_DELIVERY", "DELIVERED"),
        ],
      },
    ];
    let idx = 0;

    const app = setupServer(ownerA, tokenA, ownerB, tokenB, async (who, id) => {
      if (who.id !== ownerA.id || id !== orderId) {
        throw new CartError(404, "ORDER_NOT_FOUND", "Order not found.");
      }
      const cur = stages[Math.min(idx, stages.length - 1)]!;
      idx += 1;
      return makeTracking(orderId, cur.status, cur.events);
    });
    const srv = await start(app);
    try {
      // Cross-user isolation: User B gets 404 JSON BEFORE stream opens.
      const denyRes = await fetch(`${srv.base}/api/orders/${orderId}/stream`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      expect(denyRes.status).toBe(404);
      expect(denyRes.headers.get("content-type")).toMatch(/application\/json/);

      // Reset index for Owner A
      idx = 0;
      const res = await fetch(`${srv.base}/api/orders/${orderId}/stream`, {
        headers: { Authorization: `Bearer ${tokenA}`, Accept: "text/event-stream" },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
      const rawBody = await res.text();

      // Strict redaction: never leak delivery.label or nextTransitionAt
      expect(rawBody).not.toContain("SECRET_HOME_LABEL_DO_NOT_LEAK");
      expect(rawBody).not.toContain("nextTransitionAt");

      const parsed = consumeOrderSseBuffer("", rawBody + "\n\n");
      expect(parsed.invalidFrames).toBe(0);
      expect(parsed.events[0]?.type).toBe("snapshot");
      const updates = parsed.events.filter((e) => e.type === "status_update");
      expect(updates.map((u) => u.status)).toEqual([
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
      ]);
      const terminal = parsed.events[parsed.events.length - 1]!;
      expect(terminal.type).toBe("terminal");
      if (terminal.type === "terminal") {
        expect(terminal.status).toBe("DELIVERED");
      }
    } finally {
      await srv.close();
    }
  });

  it("closes immediately with terminal CANCELLED and supports Last-Event-ID catch-up without duplicates", async () => {
    const ownerA: Identity = { id: randomUUID(), kind: "evaluation" };
    const ownerB: Identity = { id: randomUUID(), kind: "evaluation" };
    const tokenA = newToken();
    const tokenB = newToken();
    const orderId = randomUUID();
    const events = [
      makeEvent(1, null, "PLACED", "checkout"),
      makeEvent(2, "PLACED", "CANCELLED", "user"),
    ];

    const app = setupServer(ownerA, tokenA, ownerB, tokenB, async (who, id) => {
      if (who.id !== ownerA.id || id !== orderId) {
        throw new CartError(404, "ORDER_NOT_FOUND", "Order not found.");
      }
      return makeTracking(orderId, "CANCELLED", events);
    });
    const srv = await start(app);
    try {
      const res = await fetch(`${srv.base}/api/orders/${orderId}/stream`, {
        headers: {
          Authorization: `Bearer ${tokenA}`,
          Accept: "text/event-stream",
          "Last-Event-ID": "1",
        },
      });
      expect(res.status).toBe(200);
      const rawBody = await res.text();
      const parsed = consumeOrderSseBuffer("", rawBody + "\n\n");
      expect(parsed.events.map((e) => e.type)).toEqual(["snapshot", "status_update", "terminal"]);
      // Only sequence > 1 emitted as status_update
      const update = parsed.events[1]!;
      expect(update.type === "status_update" && update.event.sequence).toBe(2);
    } finally {
      await srv.close();
    }
  });

  it("stops polling cleanly on client disconnect without leaking timers", async () => {
    const ownerA: Identity = { id: randomUUID(), kind: "evaluation" };
    const ownerB: Identity = { id: randomUUID(), kind: "evaluation" };
    const tokenA = newToken();
    const tokenB = newToken();
    const orderId = randomUUID();
    let calls = 0;

    const app = setupServer(ownerA, tokenA, ownerB, tokenB, async () => {
      calls += 1;
      return makeTracking(orderId, "PLACED", [makeEvent(1, null, "PLACED", "checkout")]);
    });
    const srv = await start(app);
    try {
      const controller = new AbortController();
      const res = await fetch(`${srv.base}/api/orders/${orderId}/stream`, {
        headers: { Authorization: `Bearer ${tokenA}` },
        signal: controller.signal,
      });
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      await reader.read(); // Read initial snapshot
      controller.abort();
      await reader.cancel().catch(() => {});

      await new Promise((r) => setTimeout(r, 80));
      const settledCalls = calls;
      await new Promise((r) => setTimeout(r, 120));
      expect(calls).toBe(settledCalls);
    } finally {
      await srv.close();
    }
  });
});

describe("Phase 9A · Frontend order-stream SSE parser & deduplicating reducer", () => {
  it("deduplicates reconnected events and ignores backwards updates from terminal states", () => {
    const orderId = randomUUID();
    const ev1 = makeEvent(1, null, "PLACED", "checkout");
    const ev2 = makeEvent(2, "PLACED", "ACCEPTED");
    const ev5 = makeEvent(5, "OUT_FOR_DELIVERY", "DELIVERED");
    const orderPlaced = makeTracking(orderId, "PLACED", [ev1]);
    const { delivery: d1, nextTransitionAt: _n1, ...restPlaced } = orderPlaced;
    void _n1;
    const pubPlaced = { ...restPlaced, delivery: { city: d1.city, simulated: d1.simulated } };

    let state = createOrderStreamState(orderId);
    state = reduceOrderStreamEvent(state, {
      type: "snapshot",
      lastEventId: 1,
      order: pubPlaced,
    });
    // Replay duplicate sequence 1 + new sequence 2
    state = reduceOrderStreamEvent(state, {
      type: "status_update",
      lastEventId: 1,
      orderId,
      event: ev1,
      status: "PLACED",
      nextStatus: "ACCEPTED",
      cancellationEligible: true,
    });
    state = reduceOrderStreamEvent(state, {
      type: "status_update",
      lastEventId: 2,
      orderId,
      event: ev2,
      status: "ACCEPTED",
      nextStatus: "PREPARING",
      cancellationEligible: true,
    });
    expect(state.timeline.map((e) => e.sequence)).toEqual([1, 2]);
    expect(state.lastEventId).toBe(2);

    const pubDelivered = {
      ...pubPlaced,
      status: "DELIVERED" as const,
      nextStatus: null,
      cancellationEligible: false,
      timeline: [ev1, ev2, ev5],
    };
    state = reduceOrderStreamEvent(state, {
      type: "terminal",
      lastEventId: 5,
      orderId,
      status: "DELIVERED",
      order: pubDelivered,
    });
    expect(state.connection).toBe("delivered");
    // Late out-of-order replay must NOT revert DELIVERED back to ACCEPTED
    state = reduceOrderStreamEvent(state, {
      type: "status_update",
      lastEventId: 2,
      orderId,
      event: ev2,
      status: "ACCEPTED",
      nextStatus: "PREPARING",
      cancellationEligible: true,
    });
    expect(state.status).toBe("DELIVERED");
    expect(state.timeline.map((e) => e.sequence)).toEqual([1, 2, 5]);
  });
});
