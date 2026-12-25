import { Router, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { agentChatRequestSchema, identitySchema } from "@twiggy/shared";
import { authenticate, readBearerToken, type Services } from "../auth/routes.js";
import { opaque } from "../auth/tokens.js";
import type { Config } from "../config/env.js";
import { AgentServiceError, type AgentService } from "./service.js";

export function agentRoutes(
  config: Config,
  services: Services | undefined,
  agentService: AgentService,
) {
  const routes = Router();
  const protect = authenticate(services, true);

  routes.use("/agent", (req, res, next) => {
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
      res.status(403).json({
        error: { code: "ORIGIN", message: "Untrusted request origin." },
      });
      return;
    }
    next();
  });

  routes.use(
    "/agent",
    rateLimit({
      limit: 30,
      windowMs: 60000,
      legacyHeaders: false,
      standardHeaders: "draft-7",
      message: { error: { code: "RATE_LIMIT", message: "Too many assistant requests." } },
    }),
  );

  routes.post("/agent/chat", protect, async (req, res: Response) => {
    const parsed = agentChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: "INVALID_CHAT_REQUEST",
          message: "Check message, history, and optional expectedCartVersion fields.",
        },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const rawBearer = req.headers.authorization !== undefined ? readBearerToken(req) : undefined;
    const evaluationBearer =
      user.kind === "evaluation" && rawBearer && opaque.test(rawBearer) ? rawBearer : undefined;

    const controller = new AbortController();
    const stop = () => controller.abort();
    res.once("close", stop);
    try {
      const response = await agentService.chat({
        user,
        request: parsed.data,
        ...(evaluationBearer ? { evaluationBearer } : {}),
        signal: controller.signal,
      });
      if (!res.destroyed && !res.headersSent) {
        res.status(200).json(response);
      }
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (error instanceof AgentServiceError) {
        res.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Assistant request failed." },
      });
    } finally {
      res.off("close", stop);
      controller.abort();
    }
  });

  return routes;
}
