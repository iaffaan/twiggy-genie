import { randomUUID } from "node:crypto";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import express, { type ErrorRequestHandler, type RequestHandler, type Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import cors from "cors";
import { mcpPrincipal } from "../auth/routes.js";
import { delegationStore, type DelegationStore } from "../auth/delegation.js";
import { store } from "../auth/store.js";
import type { Config } from "../config/env.js";
import { createMcpServer, type RegisterTools } from "./server.js";

function reject(res: Response, status: number, message: string, code = -32000) {
  res.status(status).json({ jsonrpc: "2.0", error: { code, message }, id: null });
}

const failure: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  // Express recognizes error middleware by its four required arguments.
  void _next;
  if (res.destroyed) return;
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const kind = error && typeof error === "object" && "type" in error ? error.type : null;
  if (kind === "entity.parse.failed") return reject(res, 400, "Parse error", -32700);
  if (kind === "entity.too.large") return reject(res, 413, "Request too large");
  if (kind === "charset.unsupported" || kind === "encoding.unsupported")
    return reject(res, 415, "Unsupported encoding");
  reject(res, 500, "Internal error", -32603);
};

export function mcpEndpoint(
  config: Config,
  version: string,
  repo = store,
  register?: RegisterTools,
  delegations: DelegationStore = delegationStore,
) {
  const origins = config.MCP_ALLOWED_ORIGINS ?? [config.WEB_ORIGIN];
  let active = 0;
  const boundary: RequestHandler = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const host = req.headers.host?.toLowerCase();
    const port = req.socket.localPort;
    const allowed =
      config.MCP_ALLOWED_HOSTS ?? ["localhost", "127.0.0.1", "[::1]"].map((h) => h + ":" + port);
    const origin = req.headers.origin;
    if (
      !host ||
      req.headersDistinct.host?.length !== 1 ||
      !allowed.includes(host) ||
      (origin !== undefined &&
        (!origins.includes(origin) || req.headersDistinct.origin?.length !== 1))
    ) {
      return reject(res, 403, "Forbidden");
    }
    if (req.originalUrl.includes("?")) return reject(res, 400, "Query parameters are not accepted");
    next();
  };
  const parse = express.json({ limit: "16kb", inflate: false, strict: false });
  const processRequest: RequestHandler = async (req, res) => {
    if (active >= 32) return reject(res, 503, "Busy");
    active++;
    const controller = new AbortController();
    const requestId = randomUUID();
    res.set("X-Request-Id", requestId);
    const stop = () => controller.abort();
    res.once("close", stop);
    const deadline = setTimeout(() => {
      stop();
      if (!res.headersSent && !res.destroyed) reject(res, 504, "Request timed out");
      else res.destroy();
    }, 45000).unref();
    try {
      const identity = await mcpPrincipal(req, repo, delegations);
      if (controller.signal.aborted) return;
      if (!identity) {
        res.set("WWW-Authenticate", "Bearer");
        return reject(res, 401, "Unauthorized");
      }
      if (req.method !== "POST") {
        res.set("Allow", "POST, OPTIONS");
        return reject(res, 405, "Method not allowed");
      }
      if (!req.is("application/json")) return reject(res, 415, "Expected application/json");
      if (!req.accepts("application/json") || !req.accepts("text/event-stream"))
        return reject(res, 406, "Accept application/json and text/event-stream");
      await new Promise<void>((resolve, rejectBody) => {
        parse(req, res, (error?: unknown) => (error ? rejectBody(error) : resolve()));
      });
      if (controller.signal.aborted) return;
      // Only the March 2025 revision supports batching. Bound work per authenticated envelope.
      const revision = req.get("MCP-Protocol-Version");
      if (
        Array.isArray(req.body) &&
        ((revision && revision !== "2025-03-26") || req.body.length === 0 || req.body.length > 8)
      )
        return reject(res, 400, "Invalid batch", -32600);
      const user = Object.freeze({ id: identity.id, kind: identity.kind });
      const context = Object.freeze({
        user,
        requestId,
        signal: controller.signal,
        loadProfile: () => repo.profile(user),
      });
      const handler = createMcpHandler(() => createMcpServer(version, context, register), {
        legacy: "stateless",
        logger: {},
        maxSubscriptions: 0,
      });
      try {
        const serve = toNodeHandler({
          fetch(request, options) {
            request.headers.delete("authorization");
            request.headers.delete("cookie");
            return handler.fetch(request, options);
          },
        });
        await serve(req, res, req.body);
      } finally {
        await handler.close();
      }
    } finally {
      clearTimeout(deadline);
      res.off("close", stop);
      stop();
      active--;
    }
  };
  return [
    boundary,
    rateLimit({
      windowMs: 60000,
      limit: 240,
      legacyHeaders: false,
      standardHeaders: "draft-7",
      keyGenerator: (req) => ipKeyGenerator(req.socket.remoteAddress ?? "unknown"),
      handler: (_req, res) => reject(res, 429, "Too many requests"),
    }),
    cors({
      origin: origins,
      methods: ["POST"],
      allowedHeaders: [
        "Accept",
        "Content-Type",
        "Authorization",
        "MCP-Protocol-Version",
        "Mcp-Method",
        "Mcp-Name",
      ],
      exposedHeaders: ["X-Request-Id", "WWW-Authenticate"],
    }),
    processRequest,
    failure,
  ];
}
