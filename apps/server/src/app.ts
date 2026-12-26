import { mcpEndpoint } from "./mcp/http.js";
import { commerceTools } from "./mcp/tools.js";
import { orderRoutes } from "./orders.js";
import { cartRoutes } from "./cart.js";
import { commerceRoutes } from "./commerce.js";
import { identityRoutes, type Services } from "./auth/routes.js";
import { store } from "./auth/store.js";
import { readAgentConfig } from "./agent/config.js";
import { createHybridConversationStore } from "./agent/conversations.js";
import { agentRoutes } from "./agent/routes.js";
import { createAgentService, type AgentService } from "./agent/service.js";
import { preferenceRoutes } from "./preferences.js";
import { ping } from "@twiggy/database";
import {
  checkout,
  createOrderLifecycleService,
  createPreferenceMemoryService,
  type PreferenceMemoryService,
} from "@twiggy/commerce";
import express, { type ErrorRequestHandler, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import { readFileSync } from "node:fs";
import { apiErrorSchema, healthSchema, type ApiErrorResponse } from "@twiggy/shared";
import type { Config } from "./config/env.js";

const { version }: { version: string } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

function sendError(res: Response, status: number, error: ApiErrorResponse["error"]) {
  res.status(status).json(apiErrorSchema.parse({ error }));
}
const handleError: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  if (res.headersSent) return next(err);
  const kind = err && typeof err === "object" && "type" in err ? err.type : null;
  if (kind === "entity.parse.failed")
    return sendError(res, 400, { code: "INVALID_JSON", message: "Invalid JSON body" });
  if (kind === "entity.too.large")
    return sendError(res, 413, { code: "TOO_LARGE", message: "Body too large" });
  sendError(res, 500, { code: "INTERNAL_ERROR", message: "Request failed" });
};
export function createApp(
  config: Config,
  probe: () => Promise<boolean> = ping,
  services?: Services,
  search?: Parameters<typeof commerceRoutes>[1],
  cart?: Parameters<typeof cartRoutes>[1],
  orders = checkout(),
  lifecycle = createOrderLifecycleService(),
  agent?: AgentService,
  preferences: PreferenceMemoryService = createPreferenceMemoryService(),
) {
  const agentService =
    agent ??
    createAgentService(readAgentConfig(process.env, config.PORT), {
      delegations: services?.delegations,
      conversations: createHybridConversationStore(undefined, {
        allowMemoryFallback: config.NODE_ENV !== "production",
      }),
      preferences,
      loadProfile: (user) => (services?.repo ?? store).profile(user),
    });
  const app = express();
  app.disable("x-powered-by");
  if (config.TRUST_PROXY !== false) {
    app.set("trust proxy", config.TRUST_PROXY);
  }
  app.use((req, res, next) => {
    const start = performance.now();
    res.once("finish", () =>
      console.info(
        JSON.stringify({
          event: "request",
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        }),
      ),
    );
    next();
  });
  app.use(helmet());
  app.all(
    "/mcp",
    ...mcpEndpoint(
      config,
      version,
      services?.repo,
      commerceTools(search, cart, orders, lifecycle),
      services?.delegations,
    ),
  );
  app.use(
    cors({
      origin: [config.WEB_ORIGIN],
      methods: ["GET", "PATCH", "POST", "DELETE"],
      credentials: true,
      allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    }),
  );
  app.use(express.json({ limit: "16kb" }));
  app.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store").json(
      healthSchema.parse({
        status: "ok",
        service: "twiggy-api",
        timestamp: new Date().toISOString(),
        version,
      }),
    );
  });
  app.get("/health/db", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 5000);
      });
      if (await Promise.race([probe(), timeout])) {
        res.json({ status: "ok", database: "connected" });
        return;
      }
    } catch {
      // Keep driver details out of HTTP and application logs.
    } finally {
      clearTimeout(timer);
    }
    res.status(503).json({ status: "error", database: "unavailable" });
  });
  app.use("/api", identityRoutes(config, services));
  app.use("/api", commerceRoutes(services, search));
  app.use("/api", cartRoutes(services, cart));
  app.use("/api", orderRoutes(config, services, orders, lifecycle));
  app.use("/api", preferenceRoutes(config, services, preferences));
  app.use("/api", agentRoutes(config, services, agentService));
  app.use((_req, res) => sendError(res, 404, { code: "NOT_FOUND", message: "Route not found" }));
  app.use(handleError);
  return app;
}
