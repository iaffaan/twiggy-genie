import { Router, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import {
  CartError,
  checkout,
  createOrderLifecycleService,
  type OrderLifecycleService,
} from "@twiggy/commerce";
import {
  browserApprovalInput,
  identitySchema,
  isTerminalOrderStatus,
  orderStreamEventSchema,
  publicOrderTrackingSchema,
  reauthenticationInput,
  type OrderStreamEvent,
  type OrderTracking,
  type PublicOrderTracking,
} from "@twiggy/shared";
import { authenticate, type Services } from "./auth/routes.js";
import { provider } from "./auth/provider.js";
import type { Config } from "./config/env.js";

export type OrderStreamOptions = {
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  maxDurationMs?: number;
};

function projectPublicTracking(tracking: OrderTracking): PublicOrderTracking {
  return publicOrderTrackingSchema.parse({
    orderId: tracking.orderId,
    restaurant: tracking.restaurant,
    delivery: {
      city: tracking.delivery.city,
      simulated: tracking.delivery.simulated,
    },
    items: tracking.items,
    subtotal: tracking.subtotal,
    deliveryFee: tracking.deliveryFee,
    total: tracking.total,
    etaMinutes: tracking.etaMinutes,
    status: tracking.status,
    nextStatus: tracking.nextStatus,
    simulationAccelerated: tracking.simulationAccelerated,
    simulatorScheduled: tracking.simulatorScheduled,
    timestamps: tracking.timestamps,
    timeline: tracking.timeline,
    cancellationEligible: tracking.cancellationEligible,
    cancellationReason: tracking.cancellationReason,
  });
}

function parseLastEventId(headerValue: string | undefined, queryValue: unknown): number {
  const raw =
    typeof headerValue === "string" && headerValue.trim()
      ? headerValue.trim()
      : typeof queryValue === "string" && queryValue.trim()
        ? queryValue.trim()
        : undefined;
  if (raw === undefined) return 0;
  if (!/^\d+$/.test(raw)) {
    throw new CartError(
      400,
      "INVALID_LAST_EVENT_ID",
      "Last-Event-ID must be a non-negative integer.",
    );
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 1000) {
    throw new CartError(400, "INVALID_LAST_EVENT_ID", "Last-Event-ID is out of range.");
  }
  return parsed;
}

function maxSequence(tracking: PublicOrderTracking): number {
  return tracking.timeline.reduce((max, ev) => Math.max(max, ev.sequence), 0);
}

export function orderRoutes(
  config: Config,
  services?: Services,
  orders = checkout(),
  lifecycle: OrderLifecycleService = createOrderLifecycleService(),
  streamOptions: OrderStreamOptions = {},
) {
  const routes = Router();
  const user = (res: Response) => identitySchema.parse(res.locals.user);
  const protect = authenticate(services, true);
  const auth = services?.auth ?? provider;
  routes.use("/orders", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const safe =
    (handle: RequestHandler, allowQuery = false): RequestHandler =>
    async (req, res, next) => {
      try {
        if (!allowQuery && Object.keys(req.query).length)
          throw new CartError(400, "INVALID_REQUEST", "No query parameters allowed.");
        await handle(req, res, next);
      } catch (e) {
        if (!(e instanceof CartError)) throw e;
        res.status(e.status).json({ error: { code: e.code, message: e.message } });
      }
    };

  routes.get(
    "/orders",
    protect,
    safe(async (req, res) => {
      res.json(await lifecycle.listOrders(user(res), req.query));
    }, true),
  );
  routes.post(
    "/orders/preview",
    protect,
    safe(async (req, res) => {
      res.json(await orders.preview(user(res), req.body === undefined ? {} : req.body));
    }),
  );
  routes.post(
    "/orders/confirm",
    protect,
    safe(async (req, res) => {
      res.json(await orders.confirm(user(res), req.body));
    }),
  );
  const denyTrusted = (res: Response) =>
    res.status(403).json({
      error: {
        code: "REAUTHENTICATION_REQUIRED",
        message: "Use a trusted registered session and verify again.",
      },
    });
  const isTrustedBrowser = (req: Parameters<RequestHandler>[0], res: Response) =>
    req.headers.authorization === undefined &&
    user(res).kind === "registered" &&
    req.get("Origin") === config.WEB_ORIGIN;
  const approvalLimiter = rateLimit({
    limit: 10,
    windowMs: 60000,
    legacyHeaders: false,
    standardHeaders: "draft-7",
    message: { error: { code: "RATE_LIMIT", message: "Try again later." } },
  });

  routes.get(
    "/orders/approvals/pending",
    protect,
    safe(async (req, res) => {
      if (
        req.headers.authorization !== undefined ||
        user(res).kind !== "registered" ||
        (req.get("Origin") !== undefined && req.get("Origin") !== config.WEB_ORIGIN)
      )
        return denyTrusted(res);
      res.json(await orders.pendingApproval(user(res)));
    }),
  );
  routes.post(
    "/orders/approvals/approve",
    protect,
    approvalLimiter,
    safe(async (req, res) => {
      if (!isTrustedBrowser(req, res)) return denyTrusted(res);
      const data = browserApprovalInput.safeParse(req.body);
      if (!data.success)
        throw new CartError(400, "INVALID_APPROVAL", "Check approval and reauthentication fields.");
      const { email, password, ...proof } = data.data;
      const session = await auth.login({ email, password });
      if (!session || typeof session === "string") return denyTrusted(res);
      let subject: string | null;
      let closed: boolean;
      try {
        subject = await auth.verify(session.access);
      } finally {
        closed = await auth.logout(session.access);
      }
      if (!closed || !subject) return denyTrusted(res);
      res.json(await orders.approvePending(user(res), proof, subject));
    }),
  );
  routes.post(
    "/orders/approvals/reject",
    protect,
    approvalLimiter,
    safe(async (req, res) => {
      if (!isTrustedBrowser(req, res)) return denyTrusted(res);
      res.json(await orders.rejectPending(user(res), req.body));
    }),
  );
  routes.post(
    "/orders/approve",
    protect,
    approvalLimiter,
    safe(async (req, res) => {
      if (!isTrustedBrowser(req, res)) return denyTrusted(res);
      const data = reauthenticationInput.safeParse(req.body);
      if (!data.success)
        throw new CartError(400, "INVALID_APPROVAL", "Check approval and reauthentication fields.");
      const { email, password, ...proof } = data.data;
      const session = await auth.login({ email, password });
      if (!session || typeof session === "string") return denyTrusted(res);
      let subject: string | null;
      let closed: boolean;
      try {
        subject = await auth.verify(session.access);
      } finally {
        closed = await auth.logout(session.access);
      }
      if (!closed || !subject) return denyTrusted(res);
      res.json(await orders.approve(user(res), proof, subject));
    }),
  );
  routes.post(
    "/orders",
    protect,
    safe(async (req, res) => {
      res.json(await orders.place(user(res), req.body, req.get("Idempotency-Key")));
    }),
  );
  routes.get(
    "/orders/:orderId/tracking",
    protect,
    safe(async (req, res) => {
      res.json(await lifecycle.trackOrder(user(res), req.params.orderId));
    }),
  );

  // Phase 9A: Authenticated, owner-scoped live order-tracking SSE stream (G3/G2).
  // Checks ownership (404 ORDER_NOT_FOUND) BEFORE sending SSE headers.
  routes.get("/orders/:orderId/stream", protect, async (req, res) => {
    const queryKeys = Object.keys(req.query);
    if (queryKeys.some((k) => k !== "lastEventId")) {
      res.status(400).json({
        error: {
          code: "INVALID_REQUEST",
          message: "Only optional lastEventId query parameter is allowed.",
        },
      });
      return;
    }

    let lastSeq: number;
    let initialTracking: OrderTracking;
    try {
      lastSeq = parseLastEventId(req.get("Last-Event-ID"), req.query.lastEventId);
      initialTracking = await lifecycle.trackOrder(user(res), req.params.orderId);
    } catch (e) {
      if (e instanceof CartError) {
        res.status(e.status).json({ error: { code: e.code, message: e.message } });
        return;
      }
      res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Unable to start order tracking stream." },
      });
      return;
    }

    const owner = user(res);
    const orderId = initialTracking.orderId;
    const pollIntervalMs = Math.max(20, streamOptions.pollIntervalMs ?? 1500);
    const heartbeatIntervalMs = Math.max(100, streamOptions.heartbeatIntervalMs ?? 15000);
    const maxDurationMs = Math.max(1000, streamOptions.maxDurationMs ?? 5 * 60 * 1000);

    res.status(200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();

    let closed = false;
    let pollTimer: NodeJS.Timeout | undefined;
    let heartbeatTimer: NodeJS.Timeout | undefined;
    let maxDurationTimer: NodeJS.Timeout | undefined;
    let pollInFlight = false;
    let emittedCursor = lastSeq;

    const writeEvent = (event: OrderStreamEvent, id?: number) => {
      if (closed || res.destroyed || res.writableEnded) return;
      const safeEvent = orderStreamEventSchema.parse(event);
      if (id !== undefined) res.write(`id: ${id}\n`);
      res.write(`event: ${safeEvent.type}\ndata: ${JSON.stringify(safeEvent)}\n\n`);
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = undefined;
      }
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }
      if (maxDurationTimer) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = undefined;
      }
      res.off("close", cleanup);
      req.off("close", cleanup);
      if (!res.destroyed && !res.writableEnded) res.end();
    };

    res.once("close", cleanup);
    req.once("close", cleanup);

    const initialPublic = projectPublicTracking(initialTracking);
    const initialMaxSeq = maxSequence(initialPublic);

    // Emit immediate authoritative snapshot so clients never miss offline transitions.
    writeEvent(
      {
        type: "snapshot",
        lastEventId: initialMaxSeq,
        order: initialPublic,
      },
      initialMaxSeq,
    );

    // On reconnect with Last-Event-ID, emit missed transitions strictly > lastSeq.
    if (lastSeq > 0) {
      for (const ev of initialPublic.timeline) {
        if (ev.sequence > lastSeq) {
          writeEvent(
            {
              type: "status_update",
              lastEventId: ev.sequence,
              orderId,
              event: ev,
              status: ev.status,
              nextStatus: ev.status === initialPublic.status ? initialPublic.nextStatus : null,
              cancellationEligible:
                ev.status === initialPublic.status ? initialPublic.cancellationEligible : false,
            },
            ev.sequence,
          );
        }
      }
    }
    emittedCursor = Math.max(emittedCursor, initialMaxSeq);

    if (isTerminalOrderStatus(initialPublic.status)) {
      writeEvent(
        {
          type: "terminal",
          lastEventId: initialMaxSeq,
          orderId,
          status: initialPublic.status as "DELIVERED" | "CANCELLED",
          order: initialPublic,
        },
        initialMaxSeq,
      );
      cleanup();
      return;
    }

    heartbeatTimer = setInterval(() => {
      writeEvent({ type: "heartbeat", timestamp: new Date().toISOString() });
    }, heartbeatIntervalMs).unref();

    maxDurationTimer = setTimeout(() => {
      cleanup();
    }, maxDurationMs).unref();

    pollTimer = setInterval(() => {
      if (closed || pollInFlight) return;
      pollInFlight = true;
      void lifecycle
        .trackOrder(owner, orderId)
        .then((latest) => {
          if (closed) return;
          const pub = projectPublicTracking(latest);
          const curMax = maxSequence(pub);
          for (const ev of pub.timeline) {
            if (ev.sequence > emittedCursor) {
              writeEvent(
                {
                  type: "status_update",
                  lastEventId: ev.sequence,
                  orderId,
                  event: ev,
                  status: pub.status,
                  nextStatus: pub.nextStatus,
                  cancellationEligible: pub.cancellationEligible,
                },
                ev.sequence,
              );
              emittedCursor = Math.max(emittedCursor, ev.sequence);
            }
          }
          if (isTerminalOrderStatus(pub.status)) {
            writeEvent(
              {
                type: "terminal",
                lastEventId: curMax,
                orderId,
                status: pub.status as "DELIVERED" | "CANCELLED",
                order: pub,
              },
              curMax,
            );
            cleanup();
          }
        })
        .catch(() => {
          if (closed) return;
          writeEvent({
            type: "error",
            code: "STREAM_UNAVAILABLE",
            message: "Order updates temporarily unavailable.",
          });
          cleanup();
        })
        .finally(() => {
          pollInFlight = false;
        });
    }, pollIntervalMs).unref();
  });
  routes.post(
    "/orders/:orderId/cancel",
    protect,
    safe(async (req, res) => {
      res.json(
        await lifecycle.cancelOrder(
          user(res),
          req.params.orderId,
          req.body === undefined ? {} : req.body,
          req.get("Idempotency-Key"),
        ),
      );
    }),
  );
  routes.get(
    "/orders/:orderId",
    protect,
    safe(async (req, res) => {
      res.json(await orders.receipt(user(res), req.params.orderId));
    }),
  );
  return routes;
}
