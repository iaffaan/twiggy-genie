import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  DEFAULT_SIMULATOR_SCHEDULE,
  LIFECYCLE_PROGRESSION,
  assertCanCancel,
  assertValidTransition,
  canTransition,
  checkout,
  createOrderLifecycleService,
  createOrderSimulator,
  eventSequenceForTransition,
  isCancellationEligible,
  isTerminalStatus,
  nextSimulatorStatus,
  readSimulatorConfig,
  readSimulatorSchedule,
  stageDeltas,
  validateSimulatorSchedule,
  type AdvancedOrderTransition,
  type SimulatorSchedule,
} from "@twiggy/commerce";
import {
  orderHistoryResponseSchema,
  orderStatuses,
  orderTrackingSchema,
  type Identity,
  type OrderStatus,
  type OrderTransitionSource,
} from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store as authStore } from "../apps/server/src/auth/store.js";
import { digest, newToken } from "../apps/server/src/auth/tokens.js";

type OrderDbRow = {
  id: string;
  owner: string;
  previewId: string;
  cartId: string;
  version: number;
  restaurant: { id: string; name: string };
  address: {
    city: string;
    label: string | null;
    text: string | null;
    lat: number;
    lng: number;
    simulated: boolean;
  };
  subtotal: number;
  fee: number;
  total: number;
  eta: number;
  placed: Date;
  updatedAt: Date;
  acceptedAt: Date | null;
  preparingAt: Date | null;
  outForDeliveryAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  status: OrderStatus;
  nextStatus: OrderStatus | null;
  nextTransitionAt: Date | null;
  simulationAccelerated: boolean;
};

type ItemDbRow = {
  orderId: string;
  dishId: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  snapshot: Record<string, unknown>;
};

type EventDbRow = {
  orderId: string;
  status: OrderStatus;
  created: Date;
  eventId: string;
  sequence: number;
  previousStatus: OrderStatus | null;
  source: OrderTransitionSource;
  reason: string | null;
};

type ReplayDbRow = {
  owner: string;
  operation: string;
  keyHash: string;
  fingerprint: string;
  result: unknown;
  created: Date;
  expires: Date;
};

type LifecycleFixtureState = {
  orders: OrderDbRow[];
  items: ItemDbRow[];
  events: EventDbRow[];
  replays: ReplayDbRow[];
  restaurants: Map<string, { id: string; name: string }>;
  dishes: Map<string, { id: string; price: number }>;
};

function makeLifecycleFixture(initialNow = new Date("2026-12-24T10:00:00.000Z")) {
  let nowMs = initialNow.getTime();
  const clock = () => new Date(nowMs);
  const advanceTimeMs = (ms: number) => {
    nowMs += ms;
  };
  let failEventInsert = false;
  let hookBeforeCancelUpdate: (() => Promise<void>) | undefined;
  let tail = Promise.resolve();

  let db: LifecycleFixtureState = {
    orders: [],
    items: [],
    events: [],
    replays: [],
    restaurants: new Map([["R025", { id: "R025", name: "Dosa Co 25" }]]),
    dishes: new Map([["D0618", { id: "D0618", price: 272 }]]),
  };

  function seedOrder(
    ownerId: string,
    opts: {
      placed?: Date;
      status?: OrderStatus;
      scheduled?: boolean;
      schedule?: SimulatorSchedule;
      eta?: number;
      price?: number;
      quantity?: number;
      restaurantName?: string;
    } = {},
  ) {
    const schedule = opts.schedule ?? DEFAULT_SIMULATOR_SCHEDULE;
    const placed = opts.placed ?? clock();
    const status = opts.status ?? "PLACED";
    const price = opts.price ?? 272;
    const quantity = opts.quantity ?? 1;
    const subtotal = price * quantity;
    const id = randomUUID();
    const nextStatus =
      opts.scheduled === false || isTerminalStatus(status) ? null : nextSimulatorStatus(status);
    const nextTransitionAt =
      nextStatus === null ? null : new Date(placed.getTime() + schedule.acceptedSeconds * 1000);

    const row: OrderDbRow = {
      id,
      owner: ownerId,
      previewId: randomUUID(),
      cartId: randomUUID(),
      version: 1,
      restaurant: { id: "R025", name: opts.restaurantName ?? "Dosa Co 25" },
      address: {
        city: "Bengaluru",
        label: "Home",
        text: "Private street",
        lat: 12.968013,
        lng: 77.587095,
        simulated: false,
      },
      subtotal,
      fee: 0,
      total: subtotal,
      eta: opts.eta ?? 27,
      placed,
      updatedAt: placed,
      acceptedAt: null,
      preparingAt: null,
      outForDeliveryAt: null,
      deliveredAt: null,
      cancelledAt: null,
      cancellationReason: null,
      status,
      nextStatus,
      nextTransitionAt,
      simulationAccelerated: true,
    };
    db.orders.push(row);
    db.items.push({
      orderId: id,
      dishId: "D0618",
      quantity,
      unitPrice: price,
      subtotal,
      snapshot: {
        dishId: "D0618",
        name: "Kadai Paneer (Regular)",
        quantity,
        unitPrice: price,
        subtotal,
        vegType: "veg",
        jainFriendly: false,
        spiceLevel: 4,
        prepMinutes: 15,
        allergens: ["dairy"],
        eligible: true,
        reasons: [],
      },
    });
    db.events.push({
      orderId: id,
      status: "PLACED",
      created: placed,
      eventId: randomUUID(),
      sequence: 1,
      previousStatus: null,
      source: "checkout",
      reason: null,
    });
    return row;
  }

  function advanceOneStep(
    limit: number,
    now: Date,
    schedule: SimulatorSchedule,
  ): AdvancedOrderTransition[] {
    const deltas = stageDeltas(schedule);
    const due = db.orders
      .filter(
        (o) =>
          o.nextTransitionAt !== null &&
          o.nextTransitionAt.getTime() <= now.getTime() &&
          !isTerminalStatus(o.status),
      )
      .sort(
        (a, b) =>
          a.nextTransitionAt!.getTime() - b.nextTransitionAt!.getTime() ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      )
      .slice(0, limit);

    const out: AdvancedOrderTransition[] = [];
    for (const o of due) {
      const prev = o.status;
      const next = o.nextStatus!;
      const eventAt = new Date(Math.max(o.nextTransitionAt!.getTime(), o.updatedAt.getTime()));
      const seq = eventSequenceForTransition(prev, next);
      // Enforce unique (orderId, status) and (orderId, sequence) identically to PostgreSQL constraints.
      if (db.events.some((e) => e.orderId === o.id && (e.status === next || e.sequence === seq))) {
        throw new Error("Duplicate order event prevented");
      }
      let futureStatus: OrderStatus | null = null;
      let futureAt: Date | null = null;
      if (next === "ACCEPTED") {
        o.acceptedAt = eventAt;
        futureStatus = "PREPARING";
        futureAt = new Date(eventAt.getTime() + deltas.acceptedToPreparingSec * 1000);
      } else if (next === "PREPARING") {
        o.preparingAt = eventAt;
        futureStatus = "OUT_FOR_DELIVERY";
        futureAt = new Date(eventAt.getTime() + deltas.preparingToOutSec * 1000);
      } else if (next === "OUT_FOR_DELIVERY") {
        o.outForDeliveryAt = eventAt;
        futureStatus = "DELIVERED";
        futureAt = new Date(eventAt.getTime() + deltas.outToDeliveredSec * 1000);
      } else if (next === "DELIVERED") {
        o.deliveredAt = eventAt;
      }
      o.status = next;
      o.updatedAt = eventAt;
      o.nextStatus = futureStatus;
      o.nextTransitionAt = futureAt;

      db.events.push({
        orderId: o.id,
        status: next,
        created: eventAt,
        eventId: randomUUID(),
        sequence: seq,
        previousStatus: prev,
        source: "simulator",
        reason: null,
      });
      out.push({ orderId: o.id, previousStatus: prev, newStatus: next, transitionAt: eventAt });
    }
    return out;
  }

  function advanceFn({
    limit,
    now,
    schedule,
  }: {
    limit: number;
    now: Date;
    schedule: SimulatorSchedule;
  }): Promise<AdvancedOrderTransition[]> {
    const next = tail.then(async () => advanceOneStep(limit, now, schedule));
    tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  function runTx<T>(owner: string, work: (tx: unknown) => Promise<T>): Promise<T> {
    const exec = async () => {
      const snap = structuredClone(db);
      const tx = {
        order: {
          count: async ({ where }: { where: { owner: string } }) =>
            db.orders.filter((o) => o.owner === where.owner).length,
          findMany: async ({
            where,
            skip = 0,
            take,
          }: {
            where: { owner: string };
            skip?: number;
            take?: number;
          }) => {
            const matching = db.orders
              .filter((o) => o.owner === where.owner)
              .sort(
                (a, b) =>
                  b.placed.getTime() - a.placed.getTime() ||
                  (b.id < a.id ? -1 : b.id > a.id ? 1 : 0),
              );
            const sliced =
              take === undefined ? matching.slice(skip) : matching.slice(skip, skip + take);
            return sliced.map((o) => ({
              ...structuredClone(o),
              items: db.items
                .filter((i) => i.orderId === o.id)
                .map((i) => ({ quantity: i.quantity })),
            }));
          },
          findUnique: async ({
            where,
            include,
          }: {
            where: { id: string; owner: string };
            include?: { items?: unknown; events?: unknown };
          }) => {
            const row = db.orders.find((o) => o.id === where.id && o.owner === where.owner);
            if (!row) return null;
            return {
              ...structuredClone(row),
              ...(include?.items
                ? {
                    items: db.items
                      .filter((i) => i.orderId === row.id)
                      .sort((a, b) => (a.dishId < b.dishId ? -1 : a.dishId > b.dishId ? 1 : 0))
                      .map((i) => structuredClone(i)),
                  }
                : {}),
              ...(include?.events
                ? {
                    events: db.events
                      .filter((e) => e.orderId === row.id)
                      .sort((a, b) => a.sequence - b.sequence)
                      .map((e) => structuredClone(e)),
                  }
                : {}),
            };
          },
          updateMany: async ({
            where,
            data,
          }: {
            where: { id: string; owner: string; status: OrderStatus };
            data: Partial<OrderDbRow>;
          }) => {
            if (hookBeforeCancelUpdate) {
              const hook = hookBeforeCancelUpdate;
              hookBeforeCancelUpdate = undefined;
              await hook();
            }
            const target = db.orders.find(
              (o) =>
                o.id === where.id &&
                o.owner === where.owner &&
                o.status === where.status &&
                owner === where.owner,
            );
            if (!target) return { count: 0 };
            Object.assign(target, structuredClone(data));
            return { count: 1 };
          },
        },
        orderEvent: {
          create: async ({ data }: { data: EventDbRow }) => {
            if (failEventInsert) throw new Error("Injected event insert failure");
            if (
              db.events.some(
                (e) =>
                  e.orderId === data.orderId &&
                  (e.status === data.status || e.sequence === data.sequence),
              )
            ) {
              throw new Error("Duplicate order event prevented");
            }
            db.events.push(structuredClone(data));
          },
        },
        idempotencyRecord: {
          findUnique: async ({
            where,
          }: {
            where: {
              owner_operation_keyHash: { owner: string; operation: string; keyHash: string };
            };
          }) => {
            const k = where.owner_operation_keyHash;
            const found = db.replays.find(
              (r) => r.owner === k.owner && r.operation === k.operation && r.keyHash === k.keyHash,
            );
            return found ? structuredClone(found) : null;
          },
          create: async ({ data }: { data: ReplayDbRow }) => {
            db.replays.push(structuredClone(data));
          },
        },
      };
      try {
        return await work(tx);
      } catch (err) {
        db = snap;
        throw err;
      }
    };
    const next = tail.then(exec);
    tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  return {
    get db() {
      return db;
    },
    clock,
    advanceTimeMs,
    seedOrder,
    advanceFn,
    advanceNow: (schedule: SimulatorSchedule = DEFAULT_SIMULATOR_SCHEDULE) =>
      advanceOneStep(20, clock(), schedule),
    // The transaction double implements only the Prisma operations exercised by this fixture.
    runTx: runTx as unknown as NonNullable<
      NonNullable<Parameters<typeof createOrderLifecycleService>[0]>["run"]
    >,
    setFailEventInsert: (flag: boolean) => {
      failEventInsert = flag;
    },
    setHookBeforeCancelUpdate: (fn: (() => Promise<void>) | undefined) => {
      hookBeforeCancelUpdate = fn;
    },
  };
}

describe("Order state machine", () => {
  it("allows every valid forward transition and blocks every invalid/backward/skipped transition", () => {
    const validPairs: [OrderStatus, OrderStatus, OrderTransitionSource][] = [
      ["PLACED", "ACCEPTED", "simulator"],
      ["ACCEPTED", "PREPARING", "simulator"],
      ["PREPARING", "OUT_FOR_DELIVERY", "simulator"],
      ["OUT_FOR_DELIVERY", "DELIVERED", "simulator"],
      ["PLACED", "CANCELLED", "user"],
      ["ACCEPTED", "CANCELLED", "user"],
    ];

    for (const from of orderStatuses) {
      for (const to of orderStatuses) {
        for (const source of ["checkout", "simulator", "user"] as const) {
          const expected = validPairs.some(([f, t, s]) => f === from && t === to && s === source);
          expect(canTransition(from, to, source)).toBe(expected);
          if (expected) {
            expect(assertValidTransition(from, to, source)).toBeGreaterThanOrEqual(2);
          } else {
            expect(() => assertValidTransition(from, to, source)).toThrow();
          }
        }
      }
    }

    expect(LIFECYCLE_PROGRESSION).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    expect(isTerminalStatus("DELIVERED")).toBe(true);
    expect(isTerminalStatus("CANCELLED")).toBe(true);
    expect(isTerminalStatus("OUT_FOR_DELIVERY")).toBe(false);
    expect(isCancellationEligible("PLACED")).toBe(true);
    expect(isCancellationEligible("ACCEPTED")).toBe(true);
    expect(isCancellationEligible("PREPARING")).toBe(false);
    expect(isCancellationEligible("OUT_FOR_DELIVERY")).toBe(false);
    expect(isCancellationEligible("DELIVERED")).toBe(false);
    expect(isCancellationEligible("CANCELLED")).toBe(false);
    expect(eventSequenceForTransition(null, "PLACED")).toBe(1);
    expect(() => eventSequenceForTransition("ACCEPTED", "PLACED")).toThrow();
    expect(() => assertCanCancel("PREPARING")).toThrow(/preparation/i);
    expect(() => assertCanCancel("DELIVERED")).toThrow(/Delivered/i);
    expect(() => assertCanCancel("CANCELLED")).toThrow(/already been cancelled/i);
  });
});

describe("Order simulator timing, recovery and multi-worker safety", () => {
  it("progresses through the full lifecycle at exact deterministic boundaries while preserving original ETA", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "evaluation" };
    const order = f.seedOrder(owner.id, { eta: 27 });
    const sim = createOrderSimulator({ advance: f.advanceFn, clock: f.clock });
    const service = createOrderLifecycleService({ clock: f.clock, run: f.runTx });

    // Just before 15s: stays PLACED.
    f.advanceTimeMs(14999);
    expect(await sim.tick()).toEqual([]);
    expect((await service.trackOrder(owner, order.id)).status).toBe("PLACED");

    // At 15s: ACCEPTED.
    f.advanceTimeMs(1);
    await sim.tick();
    let view = await service.trackOrder(owner, order.id);
    expect(view.status).toBe("ACCEPTED");
    expect(view.etaMinutes).toBe(27);
    expect(view.simulationAccelerated).toBe(true);
    expect(view.cancellationEligible).toBe(true);

    // At 30s: PREPARING.
    f.advanceTimeMs(15000);
    await sim.tick();
    view = await service.trackOrder(owner, order.id);
    expect(view.status).toBe("PREPARING");
    expect(view.cancellationEligible).toBe(false);

    // At 60s: OUT_FOR_DELIVERY.
    f.advanceTimeMs(30000);
    await sim.tick();
    view = await service.trackOrder(owner, order.id);
    expect(view.status).toBe("OUT_FOR_DELIVERY");

    // At 90s: DELIVERED (terminal).
    f.advanceTimeMs(30000);
    await sim.tick();
    view = await service.trackOrder(owner, order.id);
    expect(view.status).toBe("DELIVERED");
    expect(view.nextStatus).toBeNull();
    expect(view.nextTransitionAt).toBeNull();
    expect(view.simulatorScheduled).toBe(false);
    expect(view.timeline.map((e) => e.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    expect(view.timeline.map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(orderTrackingSchema.parse(view)).toBeTruthy();

    // Extra ticks never produce duplicate events or alter delivered order.
    f.advanceTimeMs(60000);
    expect(await sim.tick()).toEqual([]);
    expect(f.db.events.filter((e) => e.orderId === order.id)).toHaveLength(5);
  });

  it("recovers overdue transitions in strict chronological order after simulated server restart", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "registered" };
    const order = f.seedOrder(owner.id);
    const service = createOrderLifecycleService({ clock: f.clock, run: f.runTx });

    // Simulate backend offline for 2 minutes.
    f.advanceTimeMs(120000);
    const restartedSim = createOrderSimulator({ advance: f.advanceFn, clock: f.clock });
    const advanced = await restartedSim.tick();
    expect(advanced.map((a) => a.newStatus)).toEqual([
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
    const view = await service.trackOrder(owner, order.id);
    const placedMs = order.placed.getTime();
    expect(view.timeline.map((e) => Date.parse(e.timestamp) - placedMs)).toEqual([
      0, 15000, 30000, 60000, 90000,
    ]);
  });

  it("handles multiple simultaneous simulator workers without duplicate transitions or events", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "evaluation" };
    const o1 = f.seedOrder(owner.id);
    const o2 = f.seedOrder(owner.id);
    f.advanceTimeMs(30000);

    const worker1 = createOrderSimulator({ advance: f.advanceFn, clock: f.clock });
    const worker2 = createOrderSimulator({ advance: f.advanceFn, clock: f.clock });
    const worker3 = createOrderSimulator({ advance: f.advanceFn, clock: f.clock });
    await Promise.all([worker1.tick(), worker2.tick(), worker3.tick()]);

    for (const id of [o1.id, o2.id]) {
      const evs = f.db.events.filter((e) => e.orderId === id);
      expect(evs.map((e) => e.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING"]);
    }
  });

  it("validates custom simulator schedules and handles graceful start/stop and errors", async () => {
    expect(() =>
      validateSimulatorSchedule({
        acceptedSeconds: 30,
        preparingSeconds: 20,
        outForDeliverySeconds: 60,
        deliveredSeconds: 90,
      }),
    ).toThrow();
    expect(
      readSimulatorSchedule({
        SIMULATOR_ACCEPTED_SECONDS: "10",
        SIMULATOR_PREPARING_SECONDS: "20",
        SIMULATOR_OUT_FOR_DELIVERY_SECONDS: "40",
        SIMULATOR_DELIVERED_SECONDS: "60",
      }),
    ).toEqual({
      acceptedSeconds: 10,
      preparingSeconds: 20,
      outForDeliverySeconds: 40,
      deliveredSeconds: 60,
    });
    expect(
      stageDeltas({
        acceptedSeconds: 10,
        preparingSeconds: 20,
        outForDeliverySeconds: 40,
        deliveredSeconds: 60,
      }),
    ).toEqual({
      acceptedToPreparingSec: 10,
      preparingToOutSec: 20,
      outToDeliveredSec: 20,
    });

    let errors = 0;
    const sim = createOrderSimulator({
      advance: async () => {
        throw new Error("Simulated transient DB failure");
      },
      onError: () => {
        errors += 1;
      },
    });
    sim.start();
    await sim.stop();
    expect(errors).toBe(1);
  });

  it("rejects non-increasing or invalid simulator settings in readSimulatorConfig", () => {
    expect(() =>
      readSimulatorConfig({
        SIMULATOR_ACCEPTED_SECONDS: "30",
        SIMULATOR_PREPARING_SECONDS: "30",
        SIMULATOR_OUT_FOR_DELIVERY_SECONDS: "60",
        SIMULATOR_DELIVERED_SECONDS: "90",
      }),
    ).toThrow();
    expect(() => readSimulatorConfig({ SIMULATOR_ENABLED: "yes" })).toThrow();
    expect(() => readSimulatorConfig({ SIMULATOR_BATCH_SIZE: "51" })).toThrow();
    expect(readSimulatorConfig({}).enabled).toBe(true);
  });
});

describe("Order cancellation, concurrency and rollback", () => {
  it("cancels while PLACED (seq 2) and while ACCEPTED (seq 3) and rejects later stages", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "registered" };
    const service = createOrderLifecycleService({ clock: f.clock, run: f.runTx });

    // Cancel while PLACED.
    const oPlaced = f.seedOrder(owner.id);
    const c1 = await service.cancelOrder(owner, oPlaced.id, { reason: "Changed mind" });
    expect(c1.status).toBe("CANCELLED");
    expect(c1.cancellationReason).toBe("Changed mind");
    expect(c1.nextStatus).toBeNull();
    expect(c1.nextTransitionAt).toBeNull();
    expect(c1.timeline.at(-1)).toMatchObject({
      sequence: 2,
      previousStatus: "PLACED",
      status: "CANCELLED",
      source: "user",
      reason: "Changed mind",
    });

    // Repeated unkeyed cancellation rejects cleanly without duplicate events.
    await expect(service.cancelOrder(owner, oPlaced.id)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_ALREADY_CANCELLED",
    });
    expect(f.db.events.filter((e) => e.orderId === oPlaced.id)).toHaveLength(2);

    // Cancel while ACCEPTED.
    const oAccepted = f.seedOrder(owner.id);
    f.advanceTimeMs(15000);
    f.advanceNow();
    const c2 = await service.cancelOrder(owner, oAccepted.id, { reason: "Delay" });
    expect(c2.status).toBe("CANCELLED");
    expect(c2.timeline.at(-1)).toMatchObject({
      sequence: 3,
      previousStatus: "ACCEPTED",
      status: "CANCELLED",
      source: "user",
    });

    // Simulator never revives cancelled orders.
    f.advanceTimeMs(120000);
    expect(f.advanceNow()).toEqual([]);

    // Reject cancellation during PREPARING, OUT_FOR_DELIVERY, and DELIVERED.
    const oLate = f.seedOrder(owner.id);
    f.advanceTimeMs(30000);
    f.advanceNow(); // ACCEPTED
    f.advanceNow(); // PREPARING
    await expect(service.cancelOrder(owner, oLate.id)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_NOT_CANCELLABLE",
    });

    f.advanceTimeMs(30000);
    f.advanceNow(); // OUT_FOR_DELIVERY
    await expect(service.cancelOrder(owner, oLate.id)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_NOT_CANCELLABLE",
    });

    f.advanceTimeMs(30000);
    f.advanceNow(); // DELIVERED
    await expect(service.cancelOrder(owner, oLate.id)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_ALREADY_DELIVERED",
    });
  });

  it("handles concurrent cancellations, keyed replay and simulator races cleanly", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "registered" };
    const service = createOrderLifecycleService({ clock: f.clock, run: f.runTx });

    // Two simultaneous unkeyed cancellations -> exactly one 200, one 409 ORDER_ALREADY_CANCELLED.
    const o1 = f.seedOrder(owner.id);
    const race = await Promise.allSettled([
      service.cancelOrder(owner, o1.id, { reason: "First" }),
      service.cancelOrder(owner, o1.id, { reason: "Second" }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(race.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(
      (race.find((r) => r.status === "rejected") as PromiseRejectedResult).reason,
    ).toMatchObject({
      status: 409,
      code: "ORDER_ALREADY_CANCELLED",
    });
    expect(f.db.events.filter((e) => e.orderId === o1.id)).toHaveLength(2);

    // Two simultaneous keyed cancellations -> identical result, one event, one replay record.
    const o2 = f.seedOrder(owner.id);
    const [r1, r2] = await Promise.all([
      service.cancelOrder(owner, o2.id, { reason: "Retry safe" }, "cancel-key-1"),
      service.cancelOrder(owner, o2.id, { reason: "Retry safe" }, "cancel-key-1"),
    ]);
    expect(r1).toEqual(r2);
    expect(f.db.replays).toHaveLength(1);
    await expect(
      service.cancelOrder(owner, o2.id, { reason: "Different reason" }, "cancel-key-1"),
    ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });

    // Race where simulator advances PLACED -> ACCEPTED right before cancel update:
    // cancelOrder retries once and cleanly commits ACCEPTED -> CANCELLED (sequence 3).
    const o3 = f.seedOrder(owner.id);
    f.setHookBeforeCancelUpdate(async () => {
      f.advanceTimeMs(15000);
      f.advanceNow();
    });
    const r3 = await service.cancelOrder(owner, o3.id);
    expect(r3.status).toBe("CANCELLED");
    expect(r3.timeline.map((e) => e.status)).toEqual(["PLACED", "ACCEPTED", "CANCELLED"]);
    expect(r3.timeline.map((e) => e.sequence)).toEqual([1, 2, 3]);

    // Race where simulator advances to PREPARING right before cancel update:
    // cancelOrder sees PREPARING on retry and cleanly rejects.
    const o4 = f.seedOrder(owner.id);
    f.setHookBeforeCancelUpdate(async () => {
      f.advanceTimeMs(30000);
      f.advanceNow(); // ACCEPTED
      f.advanceNow(); // PREPARING
    });
    await expect(service.cancelOrder(owner, o4.id)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_NOT_CANCELLABLE",
    });
  });

  it("rolls back status update if orderEvent creation fails", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "registered" };
    const order = f.seedOrder(owner.id);
    const service = createOrderLifecycleService({ clock: f.clock, run: f.runTx });

    f.setFailEventInsert(true);
    await expect(service.cancelOrder(owner, order.id)).rejects.toThrow(
      "Injected event insert failure",
    );
    f.setFailEventInsert(false);

    const after = await service.trackOrder(owner, order.id);
    expect(after.status).toBe("PLACED");
    expect(after.timestamps.cancelledAt).toBeNull();
    expect(after.nextStatus).toBe("ACCEPTED");
    expect(after.timeline).toHaveLength(1);
  });
});

describe("Order tracking API, history pagination, snapshots and security", () => {
  it("supports paginated history, immutable snapshots, strict input validation and cross-user denial", async () => {
    const f = makeLifecycleFixture();
    const userA: Identity = { id: randomUUID(), kind: "evaluation" };
    const userB: Identity = { id: randomUUID(), kind: "evaluation" };
    const tokenA = newToken();
    const tokenB = newToken();
    const tokens = new Map<string, Identity>([
      [digest(tokenA), userA],
      [digest(tokenB), userB],
    ]);

    const t0 = Date.parse("2026-12-24T10:00:00.000Z");
    f.seedOrder(userA.id, { placed: new Date(t0), restaurantName: "Original Bistro", price: 272 });
    f.seedOrder(userA.id, { placed: new Date(t0 + 1000), price: 300 });
    const latest = f.seedOrder(userA.id, { placed: new Date(t0 + 2000), price: 400 });

    // Mutate catalogue map after order creation — snapshots must stay immutable.
    f.db.restaurants.set("R025", { id: "R025", name: "Renamed Bistro" });
    f.db.dishes.set("D0618", { id: "D0618", price: 999 });

    const services = {
      auth: {
        ...provider,
        async verify() {
          return null;
        },
      },
      repo: {
        ...authStore,
        async evaluation(hash: string) {
          return tokens.get(hash) ?? null;
        },
      },
    };
    const lifecycle = createOrderLifecycleService({ clock: f.clock, run: f.runTx });
    const ordersStub = checkout({ clock: f.clock, run: f.runTx });
    const app = createApp(
      parseEnv({}),
      async () => true,
      services,
      undefined,
      undefined,
      ordersStub,
      lifecycle,
    );

    // Unauthenticated access denied.
    await request(app).get("/api/orders").expect(401);
    await request(app).get(`/api/orders/${latest.id}/tracking`).expect(401);
    await request(app).post(`/api/orders/${latest.id}/cancel`).expect(401);

    // Invalid IDs vs unknown IDs.
    await request(app)
      .get("/api/orders/not-a-uuid/tracking")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(400)
      .expect((res) => expect(res.body.error.code).toBe("INVALID_ORDER_ID"));
    await request(app)
      .post("/api/orders/not-a-uuid/cancel")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(400);
    await request(app)
      .get(`/api/orders/${randomUUID()}/tracking`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(404)
      .expect((res) => expect(res.body.error.code).toBe("ORDER_NOT_FOUND"));

    // Paginated order history sorted placed DESC, id DESC.
    const p1 = await request(app)
      .get("/api/orders?page=1&limit=2")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const parsed1 = orderHistoryResponseSchema.parse(p1.body);
    expect(parsed1.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
    });
    expect(parsed1.items[0]?.orderId).toBe(latest.id);
    expect(parsed1.items[0]?.total).toBe(400);

    const p2 = await request(app)
      .get("/api/orders?page=2&limit=2")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.items[0].restaurant.name).toBe("Original Bistro");
    expect(p2.body.items[0].total).toBe(272);

    // Invalid pagination query rejected.
    await request(app)
      .get("/api/orders?page=0&limit=999")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(400);

    // Cross-user tracking and cancellation denied.
    await request(app)
      .get(`/api/orders/${latest.id}/tracking`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(404);
    await request(app)
      .post(`/api/orders/${latest.id}/cancel`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(404);

    // Client cannot supply arbitrary status or userId on cancel.
    await request(app)
      .post(`/api/orders/${latest.id}/cancel`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ status: "DELIVERED" })
      .expect(400);
    await request(app)
      .post(`/api/orders/${latest.id}/cancel`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ userId: userB.id })
      .expect(400);

    // Verify private street address, confirmation IDs, tokens and approval evidence are absent.
    const tracking = await request(app)
      .get(`/api/orders/${latest.id}/tracking`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(tracking.text).not.toMatch(/Private street|confirmationId|challengeId|digest/);
    expect(tracking.headers["cache-control"]).toBe("no-store");

    // Verify valid cancellation succeeds and returns CANCELLED tracking view.
    const cancelled = await request(app)
      .post(`/api/orders/${latest.id}/cancel`)
      .set("Authorization", `Bearer ${tokenA}`)
      .set("Idempotency-Key", "http-cancel-1")
      .send({ reason: "Testing cancel" })
      .expect(200);
    expect(cancelled.body.status).toBe("CANCELLED");
    expect(cancelled.body.cancellationEligible).toBe(false);
    expect(cancelled.body.cancellationReason).toBe("Testing cancel");

    // Immutable Phase 5B receipt at GET /api/orders/:orderId remains PLACED even after cancellation.
    const receiptAfterCancel = await request(app)
      .get(`/api/orders/${latest.id}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(receiptAfterCancel.body.status).toBe("PLACED");
    expect(receiptAfterCancel.body.total).toBe(400);
    expect(receiptAfterCancel.body.restaurant.name).toBe("Dosa Co 25");
  });
});

describe("Independent lifecycle HTTP review", () => {
  it("protects registered cookie tracking, rejects foreign access and requires trusted origin on cancellation (mock provider)", async () => {
    const f = makeLifecycleFixture();
    const owner: Identity = { id: randomUUID(), kind: "registered" };
    const other: Identity = { id: randomUUID(), kind: "registered" };
    const order = f.seedOrder(owner.id);
    const origin = "https://twiggy.example";
    const app = createApp(
      parseEnv({ WEB_ORIGIN: origin }),
      async () => true,
      {
        auth: {
          ...provider,
          verify: async (token) => (token === "fixture.owner.jwt" ? owner.id : other.id),
        },
        repo: { ...authStore, registered: async (id) => (id === owner.id ? owner : other) },
      },
      undefined,
      undefined,
      checkout({ clock: f.clock, run: f.runTx }),
      createOrderLifecycleService({ clock: f.clock, run: f.runTx }),
    );
    const path = "/api/orders/" + order.id;
    const cookie = "tg_access=fixture.owner.jwt",
      foreign = "tg_access=fixture.other.jwt";
    await request(app)
      .get(path + "/tracking")
      .expect(401);
    await request(app)
      .get(path + "/tracking")
      .set("Cookie", foreign)
      .expect(404);
    await request(app)
      .get(path + "/tracking")
      .set("Cookie", cookie)
      .expect(200);
    await request(app)
      .post(path + "/cancel")
      .set("Cookie", foreign)
      .set("Origin", origin)
      .send({})
      .expect(404);
    await request(app)
      .post(path + "/cancel")
      .set("Cookie", cookie)
      .send({})
      .expect(403);
    await request(app)
      .post(path + "/cancel")
      .set("Cookie", cookie)
      .set("Origin", "https://untrusted.example")
      .send({})
      .expect(403);
    await request(app)
      .post(path + "/cancel")
      .set("Cookie", cookie)
      .set("Origin", origin)
      .send({})
      .expect(200);
    expect(f.db.events.map((e) => e.status)).toEqual(["PLACED", "CANCELLED"]);
  });
  it("requests one repeatable snapshot for order and timeline reads", async () => {
    const f = makeLifecycleFixture();
    const who: Identity = { id: randomUUID(), kind: "registered" };
    const order = f.seedOrder(who.id);
    let isolation: string | undefined;
    const svc = createOrderLifecycleService({
      run: (owner, work, level) => {
        isolation = level;
        return f.runTx(owner, work, level);
      },
    });
    const status = await svc.trackOrder(who, order.id);
    expect(isolation).toBe("RepeatableRead");
    expect(status.timeline.at(-1)?.status).toBe(status.status);
  });
});
