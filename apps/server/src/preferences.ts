import { Router, type Request, type Response } from "express";
import {
  preferenceMemoryResetBodySchema,
  preferenceMemoryResetResponseSchema,
  preferenceMemoryResponseSchema,
  type Identity,
} from "@twiggy/shared";
import { createPreferenceMemoryService, type PreferenceMemoryService } from "@twiggy/commerce";
import type { Config } from "./config/env.js";
import { authenticate, type Services } from "./auth/routes.js";

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

export function preferenceRoutes(
  config: Config,
  services?: Services,
  preferences: PreferenceMemoryService = createPreferenceMemoryService(),
) {
  const routes = Router();
  const protect = authenticate(services, true);

  routes.use("/preferences", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    const browserWrite =
      req.method !== "GET" &&
      req.headers.cookie !== undefined &&
      req.headers.authorization === undefined;
    if (
      (origin !== undefined && origin !== config.WEB_ORIGIN) ||
      (browserWrite && origin !== config.WEB_ORIGIN)
    ) {
      return fail(res, 403, "ORIGIN", "Untrusted request origin.");
    }
    next();
  });

  routes.get("/preferences/memory", protect, async (_req, res) => {
    const user = res.locals.user as Identity;
    try {
      const memory = await preferences.get(user);
      res.status(200).json(preferenceMemoryResponseSchema.parse(memory));
    } catch {
      fail(res, 503, "PREFERENCES_UNAVAILABLE", "Preference memory is temporarily unavailable.");
    }
  });

  const handleReset = async (req: Request, res: Response) => {
    const rawBody = req.body === undefined || req.body === null ? {} : req.body;
    const parsedBody = preferenceMemoryResetBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return fail(res, 400, "INVALID_INPUT", "Unexpected fields in preference reset request.");
    }
    const user = res.locals.user as Identity;
    try {
      const result = await preferences.reset(user);
      res.status(200).json(preferenceMemoryResetResponseSchema.parse(result));
    } catch {
      fail(res, 503, "PREFERENCES_UNAVAILABLE", "Could not reset preference memory.");
    }
  };

  routes.delete("/preferences/memory", protect, handleReset);
  routes.post("/preferences/reset", protect, handleReset);

  return routes;
}
