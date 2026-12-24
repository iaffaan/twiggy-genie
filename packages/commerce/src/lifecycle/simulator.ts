import { database } from "@twiggy/database";
import type { OrderStatus } from "@twiggy/shared";

export type SimulatorSchedule = {
  acceptedSeconds: number;
  preparingSeconds: number;
  outForDeliverySeconds: number;
  deliveredSeconds: number;
};

export const DEFAULT_SIMULATOR_SCHEDULE: Readonly<SimulatorSchedule> = {
  acceptedSeconds: 15,
  preparingSeconds: 30,
  outForDeliverySeconds: 60,
  deliveredSeconds: 90,
};

function parseBoundedInt(
  raw: string | number | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string,
): number {
  const n = raw === undefined || raw === "" ? fallback : Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`Invalid simulator configuration: ${name}`);
  }
  return n;
}

export function validateSimulatorSchedule(schedule: SimulatorSchedule): SimulatorSchedule {
  const acceptedSeconds = parseBoundedInt(
    schedule.acceptedSeconds,
    DEFAULT_SIMULATOR_SCHEDULE.acceptedSeconds,
    1,
    86400,
    "SIMULATOR_ACCEPTED_SECONDS",
  );
  const preparingSeconds = parseBoundedInt(
    schedule.preparingSeconds,
    DEFAULT_SIMULATOR_SCHEDULE.preparingSeconds,
    2,
    86400,
    "SIMULATOR_PREPARING_SECONDS",
  );
  const outForDeliverySeconds = parseBoundedInt(
    schedule.outForDeliverySeconds,
    DEFAULT_SIMULATOR_SCHEDULE.outForDeliverySeconds,
    3,
    86400,
    "SIMULATOR_OUT_FOR_DELIVERY_SECONDS",
  );
  const deliveredSeconds = parseBoundedInt(
    schedule.deliveredSeconds,
    DEFAULT_SIMULATOR_SCHEDULE.deliveredSeconds,
    4,
    86400,
    "SIMULATOR_DELIVERED_SECONDS",
  );
  if (!(
    acceptedSeconds < preparingSeconds &&
    preparingSeconds < outForDeliverySeconds &&
    outForDeliverySeconds < deliveredSeconds
  )) {
    throw new Error("Simulator schedule must be strictly increasing");
  }
  return {
    acceptedSeconds,
    preparingSeconds,
    outForDeliverySeconds,
    deliveredSeconds,
  };
}

export function readSimulatorSchedule(env: NodeJS.ProcessEnv = process.env): SimulatorSchedule {
  return validateSimulatorSchedule({
    acceptedSeconds: parseBoundedInt(
      env.SIMULATOR_ACCEPTED_SECONDS,
      DEFAULT_SIMULATOR_SCHEDULE.acceptedSeconds,
      1,
      86400,
      "SIMULATOR_ACCEPTED_SECONDS",
    ),
    preparingSeconds: parseBoundedInt(
      env.SIMULATOR_PREPARING_SECONDS,
      DEFAULT_SIMULATOR_SCHEDULE.preparingSeconds,
      2,
      86400,
      "SIMULATOR_PREPARING_SECONDS",
    ),
    outForDeliverySeconds: parseBoundedInt(
      env.SIMULATOR_OUT_FOR_DELIVERY_SECONDS,
      DEFAULT_SIMULATOR_SCHEDULE.outForDeliverySeconds,
      3,
      86400,
      "SIMULATOR_OUT_FOR_DELIVERY_SECONDS",
    ),
    deliveredSeconds: parseBoundedInt(
      env.SIMULATOR_DELIVERED_SECONDS,
      DEFAULT_SIMULATOR_SCHEDULE.deliveredSeconds,
      4,
      86400,
      "SIMULATOR_DELIVERED_SECONDS",
    ),
  });
}

export type SimulatorConfig = {
  enabled: boolean;
  pollIntervalMs: number;
  batchSize: number;
  schedule: SimulatorSchedule;
};

export function readSimulatorConfig(env: NodeJS.ProcessEnv = process.env): SimulatorConfig {
  const rawEnabled = env.SIMULATOR_ENABLED;
  let enabled = true;
  if (rawEnabled !== undefined && rawEnabled !== "") {
    if (rawEnabled !== "true" && rawEnabled !== "false") {
      throw new Error("Invalid simulator configuration: SIMULATOR_ENABLED");
    }
    enabled = rawEnabled === "true";
  }
  return {
    enabled,
    pollIntervalMs: parseBoundedInt(
      env.SIMULATOR_POLL_INTERVAL_MS,
      2000,
      500,
      60000,
      "SIMULATOR_POLL_INTERVAL_MS",
    ),
    batchSize: parseBoundedInt(env.SIMULATOR_BATCH_SIZE, 20, 1, 50, "SIMULATOR_BATCH_SIZE"),
    schedule: readSimulatorSchedule(env),
  };
}

export function stageDeltas(schedule: SimulatorSchedule) {
  const valid = validateSimulatorSchedule(schedule);
  return {
    acceptedToPreparingSec: valid.preparingSeconds - valid.acceptedSeconds,
    preparingToOutSec: valid.outForDeliverySeconds - valid.preparingSeconds,
    outToDeliveredSec: valid.deliveredSeconds - valid.outForDeliverySeconds,
  };
}

export function initialTransitionAt(
  placed: Date,
  schedule: SimulatorSchedule = DEFAULT_SIMULATOR_SCHEDULE,
): Date {
  const valid = validateSimulatorSchedule(schedule);
  return new Date(placed.getTime() + valid.acceptedSeconds * 1000);
}

export type AdvancedOrderTransition = {
  orderId: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
  transitionAt: Date;
};

export type AdvanceBatchFn = (params: {
  limit: number;
  now: Date;
  schedule: SimulatorSchedule;
}) => Promise<AdvancedOrderTransition[]>;

export const advanceDueOrders: AdvanceBatchFn = async (params) => advanceBatch(database(), params);

// Accept a transaction client for scoped workers. PostgreSQL owns the clock and per-order cadence.
export async function advanceBatch(
  db: Pick<ReturnType<typeof database>, "$queryRaw">,
  { limit, schedule }: Parameters<AdvanceBatchFn>[0],
) {
  const boundedLimit = parseBoundedInt(limit, 20, 1, 50, "SIMULATOR_BATCH_SIZE");
  const deltas = stageDeltas(schedule);
  const rows = await db.$queryRaw<
    {
      order_id: string;
      previous_status: OrderStatus;
      new_status: OrderStatus;
      transition_at: Date;
    }[]
  >`SELECT order_id, previous_status, new_status, transition_at
    FROM twiggy.advance_due_orders(
      ${boundedLimit}::integer,
      statement_timestamp(),
      ${deltas.acceptedToPreparingSec}::integer,
      ${deltas.preparingToOutSec}::integer,
      ${deltas.outToDeliveredSec}::integer
    )`;
  return rows.map((row) => ({
    orderId: row.order_id,
    previousStatus: row.previous_status,
    newStatus: row.new_status,
    transitionAt: row.transition_at,
  }));
}

export type OrderSimulatorOptions = {
  advance?: AdvanceBatchFn;
  schedule?: SimulatorSchedule;
  clock?: () => Date;
  pollIntervalMs?: number;
  batchSize?: number;
  maxPassesPerTick?: number;
  onError?: () => void;
};

export function createOrderSimulator({
  advance = advanceDueOrders,
  schedule = DEFAULT_SIMULATOR_SCHEDULE,
  clock = () => new Date(),
  pollIntervalMs = 2000,
  batchSize = 20,
  maxPassesPerTick = 8,
  onError,
}: OrderSimulatorOptions = {}) {
  const validSchedule = validateSimulatorSchedule(schedule);
  const interval = parseBoundedInt(pollIntervalMs, 2000, 500, 60000, "SIMULATOR_POLL_INTERVAL_MS");
  const batch = parseBoundedInt(batchSize, 20, 1, 50, "SIMULATOR_BATCH_SIZE");
  const maxPasses = parseBoundedInt(maxPassesPerTick, 8, 1, 50, "SIMULATOR_MAX_PASSES");

  let stopped = true;
  let generation = 0;
  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<AdvancedOrderTransition[]> | undefined;

  async function runPasses(epoch: number): Promise<AdvancedOrderTransition[]> {
    const advanced: AdvancedOrderTransition[] = [];
    for (let pass = 0; pass < maxPasses; pass++) {
      if (generation !== epoch) break;
      const chunk = await advance({ limit: batch, now: clock(), schedule: validSchedule });
      if (chunk.length === 0) break;
      advanced.push(...chunk);
      // Continue immediately if there may be overdue follow-up stages or additional due rows.
      if (pass + 1 >= maxPasses) break;
    }
    return advanced;
  }

  async function poll(epoch: number) {
    try {
      await tick();
    } catch {
      // Only the background loop absorbs a rejected tick. Direct callers still receive failures.
      console.error(JSON.stringify({ event: "simulator_error" }));
    }
    if (stopped || epoch !== generation) return;
    timer = setTimeout(() => {
      timer = undefined;
      void poll(epoch);
    }, interval);
    timer.unref();
  }

  function tick(): Promise<AdvancedOrderTransition[]> {
    if (inFlight) return inFlight;
    const work = runPasses(generation)
      .catch((error) => {
        if (onError) {
          onError();
          return [];
        }
        throw error;
      })
      .finally(() => {
        if (inFlight === work) inFlight = undefined;
      });
    inFlight = work;
    return work;
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      // Trigger immediate catch-up tick on startup to recover overdue transitions after restarts.
      void poll(generation);
    },
    async stop() {
      stopped = true;
      generation++;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (inFlight) {
        await inFlight.catch(() => {});
      }
    },
    tick,
    schedule: validSchedule,
  };
}

export type OrderSimulator = ReturnType<typeof createOrderSimulator>;
