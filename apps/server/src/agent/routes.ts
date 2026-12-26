import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { agentChatRequestSchema, conversationIdSchema, identitySchema } from "@twiggy/shared";
import { authenticate, readBearerToken, type Services } from "../auth/routes.js";
import { opaque } from "../auth/tokens.js";
import type { Config } from "../config/env.js";
import { AgentServiceError, type AgentService } from "./service.js";

const createConversationBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(120).optional(),
  })
  .optional();

function extractEvaluationBearer(req: Request, userKind: "registered" | "evaluation") {
  const rawBearer = req.headers.authorization !== undefined ? readBearerToken(req) : undefined;
  return userKind === "evaluation" && rawBearer && opaque.test(rawBearer) ? rawBearer : undefined;
}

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
      limit: 60,
      windowMs: 60000,
      legacyHeaders: false,
      standardHeaders: "draft-7",
      message: { error: { code: "RATE_LIMIT", message: "Too many assistant requests." } },
    }),
  );

  // Conversation management (strictly owner-scoped for both registered and evaluation users).
  routes.post("/agent/conversations", protect, async (req, res: Response) => {
    const parsed = createConversationBodySchema.safeParse(req.body === undefined ? {} : req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: "INVALID_CONVERSATION_REQUEST", message: "Invalid conversation payload." },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const created = await agentService.createConversation(user, parsed.data?.title);
    res.status(201).json(created);
  });

  routes.get("/agent/conversations", protect, async (req, res: Response) => {
    const user = identitySchema.parse(res.locals.user);
    const rawLimit = req.query.limit;
    const limit =
      typeof rawLimit === "string" && /^\d+$/.test(rawLimit)
        ? Math.min(Math.max(1, Number(rawLimit)), 50)
        : 20;
    const items = await agentService.listConversations(user, limit);
    res.status(200).json({ items });
  });

  routes.get("/agent/conversations/:conversationId", protect, async (req, res: Response) => {
    const idParsed = conversationIdSchema.safeParse(req.params.conversationId);
    if (!idParsed.success) {
      res.status(400).json({
        error: { code: "INVALID_CONVERSATION_ID", message: "Provide a valid conversation ID." },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const found = await agentService.getConversation(user, idParsed.data);
    if (!found) {
      res.status(404).json({
        error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." },
      });
      return;
    }
    res.status(200).json(found);
  });

  routes.delete("/agent/conversations/:conversationId", protect, async (req, res: Response) => {
    const idParsed = conversationIdSchema.safeParse(req.params.conversationId);
    if (!idParsed.success) {
      res.status(400).json({
        error: { code: "INVALID_CONVERSATION_ID", message: "Provide a valid conversation ID." },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const removed = await agentService.deleteConversation(user, idParsed.data);
    if (!removed) {
      res.status(404).json({
        error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." },
      });
      return;
    }
    res.sendStatus(204);
  });

  // Non-streaming chat endpoint (preserved 100% backwards-compatible with Phase 7A).
  routes.post("/agent/chat", protect, async (req, res: Response) => {
    const parsed = agentChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: "INVALID_CHAT_REQUEST",
          message: "Check message, history, conversationId, and expectedCartVersion fields.",
        },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const evaluationBearer = extractEvaluationBearer(req, user.kind);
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
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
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

  // Phase 7C typed Server-Sent Events streaming endpoint.
  routes.post("/agent/chat/stream", protect, async (req, res: Response) => {
    const parsed = agentChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: "INVALID_CHAT_REQUEST",
          message: "Check message, history, conversationId, and expectedCartVersion fields.",
        },
      });
      return;
    }
    const user = identitySchema.parse(res.locals.user);
    const evaluationBearer = extractEvaluationBearer(req, user.kind);
    const controller = new AbortController();
    const stop = () => controller.abort();
    res.once("close", stop);

    res.status(200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();

    const writeEvent = (event: unknown) => {
      if (res.destroyed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    // Emit periodic SSE comment heartbeats so intermediate proxies (Vercel/Render/HTTP2)
    // do not drop idle streams while waiting on MCP or Gemini.
    const heartbeatTimer = setInterval(() => {
      if (res.destroyed || res.writableEnded) return;
      res.write(": keepalive\n\n");
    }, 12000);
    heartbeatTimer.unref?.();

    try {
      await agentService.chatStream(
        {
          user,
          request: parsed.data,
          ...(evaluationBearer ? { evaluationBearer } : {}),
          signal: controller.signal,
        },
        writeEvent,
      );
    } catch (error) {
      if (!res.destroyed && !res.writableEnded) {
        if (error instanceof AgentServiceError) {
          writeEvent({ type: "error", code: error.code, message: error.message });
        } else {
          writeEvent({
            type: "error",
            code: "INTERNAL_ERROR",
            message: "Assistant stream failed.",
          });
        }
      }
    } finally {
      clearInterval(heartbeatTimer);
      res.off("close", stop);
      controller.abort();
      if (!res.destroyed && !res.writableEnded) res.end();
    }
  });

  return routes;
}
