import { Router, type Request, type Response } from "express";
import { CartError, createCartService, type CartService } from "@twiggy/commerce";
import { cartVersionOnlySchema, type Identity } from "@twiggy/shared";
import { authenticate, type Services } from "./auth/routes.js";
import { store } from "./auth/store.js";

function parseExpectedVersion(req: Request): { expectedVersion?: number } {
  const queryKeys = Object.keys(req.query);
  if (queryKeys.some((k) => k !== "expectedVersion")) {
    throw new CartError(400, "INVALID_CART_REQUEST", "Unexpected query parameter.");
  }
  const rawQuery = req.query.expectedVersion;
  let queryVersion: number | undefined;
  if (rawQuery !== undefined) {
    if (typeof rawQuery !== "string" || !/^\d+$/.test(rawQuery)) {
      throw new CartError(400, "INVALID_CART_REQUEST", "expectedVersion must be a whole number.");
    }
    const parsedQuery = cartVersionOnlySchema.safeParse({ expectedVersion: Number(rawQuery) });
    if (!parsedQuery.success) {
      throw new CartError(400, "INVALID_CART_REQUEST", "expectedVersion must be a valid integer.");
    }
    queryVersion = parsedQuery.data.expectedVersion;
  }

  let bodyVersion: number | undefined;
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body !== "object" || Array.isArray(req.body)) {
      throw new CartError(400, "INVALID_CART_REQUEST", "Request body must be a JSON object.");
    }
    const parsedBody = cartVersionOnlySchema.safeParse(req.body);
    if (!parsedBody.success) {
      throw new CartError(400, "INVALID_CART_REQUEST", "Check request fields and values.");
    }
    bodyVersion = parsedBody.data.expectedVersion;
  }

  if (queryVersion !== undefined && bodyVersion !== undefined && queryVersion !== bodyVersion) {
    throw new CartError(
      400,
      "INVALID_CART_REQUEST",
      "Conflicting expectedVersion values in query and body.",
    );
  }
  const expectedVersion = bodyVersion ?? queryVersion;
  return expectedVersion === undefined ? {} : { expectedVersion };
}

function sendCartError(res: Response, error: unknown): void {
  if (error instanceof CartError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    });
    return;
  }
  throw error;
}

export function cartRoutes(services?: Services, cartService: CartService = createCartService()) {
  const router = Router();
  const protect = authenticate(services, true);
  const repo = services?.repo ?? store;

  async function requireProfile(res: Response<unknown, { user: Identity }>) {
    const profile = await repo.profile(res.locals.user);
    if (!profile || typeof profile === "string") {
      res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Sign in again." } });
      return null;
    }
    return profile;
  }

  router.get("/cart", protect, async (_req, res: Response<unknown, { user: Identity }>) => {
    const profile = await requireProfile(res);
    if (!profile) return;
    try {
      res.json(await cartService.getCart(profile));
    } catch (error) {
      sendCartError(res, error);
    }
  });

  router.post("/cart/items", protect, async (req, res: Response<unknown, { user: Identity }>) => {
    const profile = await requireProfile(res);
    if (!profile) return;
    try {
      res.json(await cartService.addItem(profile, req.body, req.get("Idempotency-Key")));
    } catch (error) {
      sendCartError(res, error);
    }
  });

  router.patch(
    "/cart/items/:dishId",
    protect,
    async (req, res: Response<unknown, { user: Identity }>) => {
      const profile = await requireProfile(res);
      if (!profile) return;
      try {
        const dishId = typeof req.params.dishId === "string" ? req.params.dishId : "";
        res.json(
          await cartService.setItemQuantity(profile, dishId, req.body, req.get("Idempotency-Key")),
        );
      } catch (error) {
        sendCartError(res, error);
      }
    },
  );

  router.delete(
    "/cart/items/:dishId",
    protect,
    async (req, res: Response<unknown, { user: Identity }>) => {
      const profile = await requireProfile(res);
      if (!profile) return;
      try {
        const dishId = typeof req.params.dishId === "string" ? req.params.dishId : "";
        const version = parseExpectedVersion(req);
        res.json(
          await cartService.removeItem(profile, dishId, version, req.get("Idempotency-Key")),
        );
      } catch (error) {
        sendCartError(res, error);
      }
    },
  );

  router.post(
    "/cart/items/:dishId/replace",
    protect,
    async (req, res: Response<unknown, { user: Identity }>) => {
      const profile = await requireProfile(res);
      if (!profile) return;
      try {
        const dishId = typeof req.params.dishId === "string" ? req.params.dishId : "";
        res.json(
          await cartService.replaceItem(profile, dishId, req.body, req.get("Idempotency-Key")),
        );
      } catch (error) {
        sendCartError(res, error);
      }
    },
  );

  router.delete("/cart", protect, async (req, res: Response<unknown, { user: Identity }>) => {
    const profile = await requireProfile(res);
    if (!profile) return;
    try {
      const version = parseExpectedVersion(req);
      res.json(await cartService.clearCart(profile, version, req.get("Idempotency-Key")));
    } catch (error) {
      sendCartError(res, error);
    }
  });

  return router;
}
