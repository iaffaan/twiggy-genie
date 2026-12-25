import { z } from "zod";
import { cartVersionSchema } from "./cart.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const MAX_AGENT_HISTORY_MESSAGES = 20;
export const MAX_AGENT_MESSAGE_LENGTH = 2000;
export const MAX_AGENT_HISTORY_CONTENT_LENGTH = 4000;
export const MAX_CONVERSATION_MESSAGES = 80;
export const MAX_RECOMMENDATIONS_STORED = 20;

export const conversationIdSchema = z.uuid();
export const agentMessageRoleSchema = z.enum(["user", "assistant"]);
export type AgentMessageRole = z.infer<typeof agentMessageRoleSchema>;

export const agentConversationMessageSchema = z.strictObject({
  role: agentMessageRoleSchema,
  content: z.string().trim().min(1).max(MAX_AGENT_HISTORY_CONTENT_LENGTH),
});
export type AgentConversationMessage = z.infer<typeof agentConversationMessageSchema>;

export const agentPersistenceModeSchema = z.enum(["postgres", "memory_fallback"]);
export type AgentPersistenceMode = z.infer<typeof agentPersistenceModeSchema>;

export const agentRecommendationRefSchema = z.strictObject({
  rank: z.int().min(1).max(MAX_RECOMMENDATIONS_STORED),
  restaurantId: z.string().min(1).max(32),
  restaurantName: z.string().min(1).max(120),
  dishId: z.string().min(1).max(32),
  dishName: z.string().min(1).max(120),
  price: z.int().nonnegative(),
  estimatedTotal: z.int().nonnegative(),
  etaMinutes: z.int().nonnegative(),
  vegType: z.enum(["veg", "egg", "nonveg"]).optional(),
  jainFriendly: z.boolean().optional(),
  spiceLevel: z.int().min(0).max(5).optional(),
  allergens: z.array(z.string().max(48)).max(16).optional(),
});
export type AgentRecommendationRef = z.infer<typeof agentRecommendationRefSchema>;

export const agentActiveConstraintsSchema = z.strictObject({
  cuisine: z.string().max(100).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  excludeAllergens: z.array(z.string().max(48)).max(32).optional(),
  maxTotal: z.int().nonnegative().optional(),
  maxEta: z.int().nonnegative().optional(),
  minSpice: z.int().min(0).max(5).optional(),
  restaurantId: z.string().max(32).optional(),
});
export type AgentActiveConstraints = z.infer<typeof agentActiveConstraintsSchema>;

export const agentPendingCheckoutSchema = z.strictObject({
  confirmationDigest: z.string().regex(/^[0-9a-f]{64}$/),
  cartVersion: cartVersionSchema,
  restaurantId: z.string().min(1).max(32),
  restaurantName: z.string().min(1).max(120),
  items: z
    .array(
      z.strictObject({
        dishId: z.string().min(1).max(32),
        name: z.string().min(1).max(120),
        quantity: z.int().min(1).max(50),
        unitPrice: z.int().nonnegative(),
        subtotal: z.int().nonnegative(),
      }),
    )
    .min(1),
  subtotal: z.int().nonnegative(),
  deliveryFee: z.int().nonnegative(),
  total: z.int().nonnegative(),
  etaMinutes: z.int().nonnegative(),
  requiresHighValueApproval: z.boolean(),
  expiresAt: z.iso.datetime(),
  warnings: z
    .array(z.strictObject({ code: z.string(), dishId: z.string().optional() }))
    .default([]),
  status: z.enum(["pending", "executing"]).default("pending"),
});
export type AgentPendingCheckout = z.infer<typeof agentPendingCheckoutSchema>;

export const agentPendingCancellationSchema = z.strictObject({
  orderId: z.uuid(),
  status: z.string().min(1).max(32),
  restaurantName: z.string().min(1).max(120),
  total: z.int().nonnegative(),
  expiresAt: z.iso.datetime(),
  statusState: z.enum(["pending", "executing"]).default("pending"),
});
export type AgentPendingCancellation = z.infer<typeof agentPendingCancellationSchema>;

export const agentConversationContextSchema = z.strictObject({
  lastRecommendations: z
    .array(agentRecommendationRefSchema)
    .max(MAX_RECOMMENDATIONS_STORED)
    .default([]),
  activeConstraints: agentActiveConstraintsSchema.default({}),
  lastCartVersion: cartVersionSchema.optional(),
  lastOrderId: z.uuid().optional(),
  pendingCheckout: agentPendingCheckoutSchema.nullable().default(null),
  pendingCancellation: agentPendingCancellationSchema.nullable().default(null),
});
export type AgentConversationContext = z.infer<typeof agentConversationContextSchema>;

export const agentChatRequestSchema = z.strictObject({
  message: z.string().trim().min(1).max(MAX_AGENT_MESSAGE_LENGTH),
  conversationId: conversationIdSchema.optional(),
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
  ttftMs: z.int().nonnegative().nullable().optional(),
  convLoadMs: z.int().nonnegative().optional(),
  convSaveMs: z.int().nonnegative().optional(),
  delegationMs: z.int().nonnegative().optional(),
  mcpConnectMs: z.int().nonnegative().optional(),
  mcpToolMs: z.int().nonnegative().optional(),
});
export type AgentTimings = z.infer<typeof agentTimingsSchema>;

export const agentChatResponseSchema = z.strictObject({
  reply: z.string(),
  model: z.string().min(1),
  conversationId: conversationIdSchema.optional(),
  persistence: agentPersistenceModeSchema.optional(),
  toolCalls: z.array(agentToolTraceSchema),
  blockedActions: z.array(z.string().min(1).max(64)),
  usage: agentUsageSchema,
  timings: agentTimingsSchema,
  steps: z.int().nonnegative(),
  pendingCheckout: agentPendingCheckoutSchema
    .omit({ confirmationDigest: true })
    .nullable()
    .optional(),
  pendingCancellation: agentPendingCancellationSchema.nullable().optional(),
  recommendations: z.array(agentRecommendationRefSchema).max(MAX_RECOMMENDATIONS_STORED).optional(),
});
export type AgentChatResponse = z.infer<typeof agentChatResponseSchema>;

export const agentConversationSummarySchema = z.strictObject({
  id: conversationIdSchema,
  title: z.string().nullable(),
  messageCount: z.int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  persistence: agentPersistenceModeSchema,
});
export type AgentConversationSummary = z.infer<typeof agentConversationSummarySchema>;

export const agentConversationDetailSchema = z.strictObject({
  id: conversationIdSchema,
  title: z.string().nullable(),
  messages: z.array(
    z.strictObject({
      id: z.uuid(),
      role: agentMessageRoleSchema,
      content: z.string(),
      sequence: z.int().min(1),
      createdAt: z.iso.datetime(),
    }),
  ),
  pendingCheckout: agentPendingCheckoutSchema.omit({ confirmationDigest: true }).nullable(),
  pendingCancellation: agentPendingCancellationSchema.nullable(),
  recommendations: z
    .array(agentRecommendationRefSchema)
    .max(MAX_RECOMMENDATIONS_STORED)
    .default([]),
  lastOrderId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  persistence: agentPersistenceModeSchema,
});
export type AgentConversationDetail = z.infer<typeof agentConversationDetailSchema>;

export const agentStreamEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("conversation"),
    conversationId: conversationIdSchema,
    persistence: agentPersistenceModeSchema,
  }),
  z.strictObject({
    type: z.literal("text_delta"),
    delta: z.string(),
  }),
  z.strictObject({
    type: z.literal("tool_started"),
    tool: z.string().min(1).max(64),
    label: z.string().min(1).max(120),
  }),
  z.strictObject({
    type: z.literal("tool_completed"),
    tool: z.string().min(1).max(64),
    durationMs: z.int().nonnegative(),
    summary: z.string().min(1).max(300),
  }),
  z.strictObject({
    type: z.literal("tool_failed"),
    tool: z.string().min(1).max(64),
    durationMs: z.int().nonnegative(),
    errorCode: z.string().min(1).max(64),
    summary: z.string().min(1).max(300),
    blocked: z.boolean().default(false),
  }),
  z.strictObject({
    type: z.literal("cart_updated"),
    cart: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    type: z.literal("recommendations"),
    items: z.array(agentRecommendationRefSchema).max(MAX_RECOMMENDATIONS_STORED),
  }),
  z.strictObject({
    type: z.literal("checkout_preview"),
    preview: agentPendingCheckoutSchema.omit({ confirmationDigest: true }),
  }),
  z.strictObject({
    type: z.literal("confirmation_required"),
    kind: z.literal("checkout"),
    expiresAt: z.iso.datetime(),
    total: z.int().nonnegative(),
    requiresHighValueApproval: z.boolean(),
    message: z.string().min(1).max(400),
  }),
  z.strictObject({
    type: z.literal("high_value_approval_required"),
    approvalUrl: z.string().nullable(),
    total: z.int().nonnegative(),
    expiresAt: z.iso.datetime(),
    allowed: z.boolean(),
    message: z.string().min(1).max(400),
  }),
  z.strictObject({
    type: z.literal("order_placed"),
    orderId: z.uuid(),
    status: z.literal("PLACED"),
    total: z.int().nonnegative(),
    etaMinutes: z.int().nonnegative(),
    placedAt: z.iso.datetime(),
  }),
  z.strictObject({
    type: z.literal("order_tracking"),
    tracking: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    type: z.literal("cancellation_confirmation"),
    orderId: z.uuid(),
    status: z.string().min(1).max(32),
    total: z.int().nonnegative(),
    expiresAt: z.iso.datetime(),
    message: z.string().min(1).max(400),
  }),
  z.strictObject({
    type: z.literal("order_cancelled"),
    orderId: z.uuid(),
    previousStatus: z.enum(["PLACED", "ACCEPTED"]),
    status: z.literal("CANCELLED"),
    cancelledAt: z.iso.datetime(),
    simulated: z.literal(true),
  }),
  z.strictObject({
    type: z.literal("error"),
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(400),
  }),
  z.strictObject({
    type: z.literal("metadata"),
    model: z.string().min(1),
    steps: z.int().nonnegative(),
    usage: agentUsageSchema,
    timings: agentTimingsSchema,
    blockedActions: z.array(z.string().min(1).max(64)),
  }),
  z.strictObject({
    type: z.literal("done"),
    conversationId: conversationIdSchema,
    reply: z.string(),
  }),
]);
export type AgentStreamEvent = z.infer<typeof agentStreamEventSchema>;
