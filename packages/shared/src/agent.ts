import { z } from "zod";
import { cartVersionSchema } from "./cart.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const MAX_AGENT_HISTORY_MESSAGES = 20;
export const MAX_AGENT_MESSAGE_LENGTH = 2000;
export const MAX_AGENT_HISTORY_CONTENT_LENGTH = 4000;

export const agentMessageRoleSchema = z.enum(["user", "assistant"]);
export type AgentMessageRole = z.infer<typeof agentMessageRoleSchema>;

export const agentConversationMessageSchema = z.strictObject({
  role: agentMessageRoleSchema,
  content: z.string().trim().min(1).max(MAX_AGENT_HISTORY_CONTENT_LENGTH),
});
export type AgentConversationMessage = z.infer<typeof agentConversationMessageSchema>;

export const agentChatRequestSchema = z.strictObject({
  message: z.string().trim().min(1).max(MAX_AGENT_MESSAGE_LENGTH),
  history: z.array(agentConversationMessageSchema).max(MAX_AGENT_HISTORY_MESSAGES).default([]),
  expectedCartVersion: cartVersionSchema.optional(),
});
export type AgentChatRequest = z.infer<typeof agentChatRequestSchema>;

export const agentToolStatusSchema = z.enum(["ok", "error", "blocked"]);
export const agentToolTraceSchema = z.strictObject({
  tool: z.string().min(1).max(64),
  status: agentToolStatusSchema,
  durationMs: z.int().nonnegative(),
  errorCode: z.string().min(1).max(64).optional(),
  summary: z.string().min(1).max(300),
});
export type AgentToolTrace = z.infer<typeof agentToolTraceSchema>;

export const agentUsageSchema = z.strictObject({
  inputTokens: z.int().nonnegative().nullable(),
  outputTokens: z.int().nonnegative().nullable(),
  totalTokens: z.int().nonnegative().nullable(),
});
export type AgentUsage = z.infer<typeof agentUsageSchema>;

export const agentTimingsSchema = z.strictObject({
  totalMs: z.int().nonnegative(),
  geminiMs: z.int().nonnegative(),
  mcpMs: z.int().nonnegative(),
});
export type AgentTimings = z.infer<typeof agentTimingsSchema>;

export const agentChatResponseSchema = z.strictObject({
  reply: z.string(),
  model: z.string().min(1),
  toolCalls: z.array(agentToolTraceSchema),
  blockedActions: z.array(z.string().min(1).max(64)),
  usage: agentUsageSchema,
  timings: agentTimingsSchema,
  steps: z.int().nonnegative(),
});
export type AgentChatResponse = z.infer<typeof agentChatResponseSchema>;
