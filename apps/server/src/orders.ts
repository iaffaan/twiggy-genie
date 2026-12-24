import { Router, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import {
  CartError,
  checkout,
  createOrderLifecycleService,
  type OrderLifecycleService,
} from "@twiggy/commerce";
import { reauthenticationInput, identitySchema } from "@twiggy/shared";
import { authenticate, type Services } from "./auth/routes.js";
import { provider } from "./auth/provider.js";
import type { Config } from "./config/env.js";

export function orderRoutes(
  config: Config,
  services?: Services,
  orders = checkout(),
  lifecycle: OrderLifecycleService = createOrderLifecycleService(),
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
  routes.post(
    "/orders/approve",
    protect,
    rateLimit({
      limit: 10,
      windowMs: 60000,
      message: { error: { code: "RATE_LIMIT", message: "Try again later." } },
    }),
    safe(async (req, res) => {
      const denied = () =>
        res.status(403).json({
          error: {
            code: "REAUTHENTICATION_REQUIRED",
            message: "Use a trusted registered session and verify again.",
          },
        });
      if (
        req.headers.authorization !== undefined ||
        user(res).kind !== "registered" ||
        req.get("Origin") !== config.WEB_ORIGIN
      )
        return denied();
      const data = reauthenticationInput.safeParse(req.body);
      if (!data.success)
        throw new CartError(400, "INVALID_APPROVAL", "Check approval and reauthentication fields.");
      const { email, password, ...proof } = data.data;
      const session = await auth.login({ email, password });
      if (!session || typeof session === "string") return denied();
      let subject: string | null;
      let closed: boolean;
      try {
        subject = await auth.verify(session.access);
      } finally {
        closed = await auth.logout(session.access);
      }
      if (!closed || !subject) return denied();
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
