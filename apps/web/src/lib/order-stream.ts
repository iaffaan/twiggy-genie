// Pure live order-tracking SSE parser and timeline deduplicating reducer.
// Shared between the Next.js OrdersDrawer and Vitest unit tests (zero DOM/React coupling).
import {
  isTerminalOrderStatus,
  orderStreamEventSchema,
  type OrderEventView,
  type OrderStatus,
  type OrderStreamEvent,
  type PublicOrderTracking,
} from "@twiggy/shared";

export type OrderConnectionStatus =
  "idle" | "connecting" | "live" | "reconnecting" | "delivered" | "cancelled" | "error";

export type OrderStreamState = {
  orderId: string | null;
  order: PublicOrderTracking | null;
  status: OrderStatus | null;
  timeline: OrderEventView[];
  lastEventId: number;
  connection: OrderConnectionStatus;
  error: { code: string; message: string } | null;
  lastHeartbeatAt: string | null;
};

export function createOrderStreamState(orderId: string | null = null): OrderStreamState {
  return {
    orderId,
    order: null,
    status: null,
    timeline: [],
    lastEventId: 0,
    connection: orderId ? "connecting" : "idle",
    error: null,
    lastHeartbeatAt: null,
  };
}

// Merge events deterministically by sequence and eventId so reconnects never duplicate rows.
export function mergeOrderTimeline(
  existing: readonly OrderEventView[],
  incoming: readonly OrderEventView[],
): OrderEventView[] {
  const bySeq = new Map<number, OrderEventView>();
  for (const ev of existing) bySeq.set(ev.sequence, ev);
  for (const ev of incoming) {
    if (!bySeq.has(ev.sequence)) {
      bySeq.set(ev.sequence, ev);
    }
  }
  return [...bySeq.values()].sort((a, b) => a.sequence - b.sequence);
}

export function consumeOrderSseBuffer(
  buffer: string,
  chunk: string,
): { events: OrderStreamEvent[]; rest: string; invalidFrames: number } {
  const combined = (buffer + chunk).replace(/\r\n/g, "\n");
  const parts = combined.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: OrderStreamEvent[] = [];
  let invalidFrames = 0;

  for (const frame of parts) {
    const dataLines = frame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0) continue;
    const raw = dataLines.join("\n").trim();
    if (!raw) continue;
    try {
      const json: unknown = JSON.parse(raw);
      const parsed = orderStreamEventSchema.safeParse(json);
      if (parsed.success) {
        events.push(parsed.data);
      } else {
        invalidFrames += 1;
      }
    } catch {
      invalidFrames += 1;
    }
  }

  return { events, rest, invalidFrames };
}

export function reduceOrderStreamEvent(
  state: OrderStreamState,
  event: OrderStreamEvent,
): OrderStreamState {
  switch (event.type) {
    case "snapshot": {
      const timeline = mergeOrderTimeline(state.timeline, event.order.timeline);
      const maxSeq = Math.max(
        state.lastEventId,
        event.lastEventId,
        ...timeline.map((e) => e.sequence),
      );
      const conn: OrderConnectionStatus =
        event.order.status === "DELIVERED"
          ? "delivered"
          : event.order.status === "CANCELLED"
            ? "cancelled"
            : "live";
      return {
        ...state,
        orderId: event.order.orderId,
        order: { ...event.order, timeline },
        status: event.order.status,
        timeline,
        lastEventId: maxSeq,
        connection: conn,
        error: null,
      };
    }
    case "status_update": {
      const timeline = mergeOrderTimeline(state.timeline, [event.event]);
      const maxSeq = Math.max(state.lastEventId, event.lastEventId, event.event.sequence);
      // Never move backwards from a terminal state if an out-of-order replay arrives.
      const keepExistingStatus = state.status !== null && isTerminalOrderStatus(state.status);
      const nextStatus = keepExistingStatus ? state.status! : event.status;
      return {
        ...state,
        orderId: event.orderId,
        order: state.order
          ? {
              ...state.order,
              status: nextStatus,
              nextStatus: keepExistingStatus ? null : event.nextStatus,
              cancellationEligible: keepExistingStatus ? false : event.cancellationEligible,
              timeline,
            }
          : null,
        status: nextStatus,
        timeline,
        lastEventId: maxSeq,
        connection:
          nextStatus === "DELIVERED"
            ? "delivered"
            : nextStatus === "CANCELLED"
              ? "cancelled"
              : "live",
        error: null,
      };
    }
    case "heartbeat":
      return {
        ...state,
        lastHeartbeatAt: event.timestamp,
      };
    case "terminal": {
      const timeline = mergeOrderTimeline(state.timeline, event.order.timeline);
      const maxSeq = Math.max(
        state.lastEventId,
        event.lastEventId,
        ...timeline.map((e) => e.sequence),
      );
      return {
        ...state,
        orderId: event.orderId,
        order: { ...event.order, timeline },
        status: event.status,
        timeline,
        lastEventId: maxSeq,
        connection: event.status === "DELIVERED" ? "delivered" : "cancelled",
        error: null,
      };
    }
    case "error":
      return {
        ...state,
        connection: "error",
        error: { code: event.code, message: event.message },
      };
  }
}
