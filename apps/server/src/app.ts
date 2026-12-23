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
export function createApp(config: Config) {
  const app = express();
  app.disable("x-powered-by");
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
  app.use(cors({ origin: [config.WEB_ORIGIN], methods: ["GET"] }));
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
  app.use((_req, res) => sendError(res, 404, { code: "NOT_FOUND", message: "Route not found" }));
  app.use(handleError);
  return app;
}
