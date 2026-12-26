import { createHash, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, isStepCount, jsonSchema, streamText, tool, type ToolSet } from "ai";
import {
  agentChatResponseSchema,
  agentConversationContextSchema,
  formatCustomerTime,
  type AgentChatRequest,
  type AgentChatResponse,
  type AgentConversationContext,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentPendingCancellation,
  type AgentPendingCheckout,
  type AgentStreamEvent,
  type AgentToolTrace,
  type Identity,
  type Profile,
} from "@twiggy/shared";
import {
  delegationDigest,
  delegationStore,
  MCP_AUDIENCE,
  MCP_DEFAULT_SCOPE,
  type DelegationStore,
} from "../auth/delegation.js";
import { digest } from "../auth/tokens.js";
import {
  buildCompactContextNote,
  cancelIdempotencyKey,
  checkoutIdempotencyKey,
  classifyCancellationConfirmation,
  classifyCheckoutConfirmation,
  extractRecommendationsFromToolResult,
  parseSimpleQuantityDelta,
  reconcileRecommendationsWithReply,
  resolveOrdinalReference,
  withConversationLock,
} from "./authorization.js";
import type { AgentConfig } from "./config.js";
import {
  ConfirmationVault,
  ConversationStorageError,
  defaultConfirmationVault,
  defaultConversationStore,
  toConversationDetail,
  type ConversationStore,
  type StoredConversation,
} from "./conversations.js";
import {
  canonicalToolArgsKey,
  checkToolAuthorization,
  formatUtcTimestampsForCustomer,
  friendlyToolLabel,
  redactSensitiveText,
  sanitizeAllergenSafetyClaims,
  sanitizeJsonSchemaForGemini,
  sanitizeToolOutputForModel,
  TERMINAL_BUSINESS_ERROR_CODES,
} from "./guardrails.js";
import {
  connectTwiggyMcpClient,
  McpClientError,
  type DiscoveredMcpTool,
  type TwiggyMcpClient,
} from "./mcp-client.js";
import { formatPreferenceMemoryHint, type PreferenceMemoryService } from "@twiggy/commerce";
import { GENIE_SYSTEM_INSTRUCTIONS } from "./prompt.js";

const MAX_MODEL_CONTEXT_MESSAGES = 12;
const CANCELLATION_CONFIRM_TTL_MS = 5 * 60 * 1000;

export class AgentServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(redactSensitiveText(message));
    this.name = "AgentServiceError";
  }
}

export type AgentTurnInput = Readonly<{
  user: Identity;
  request: AgentChatRequest;
  evaluationBearer?: string;
  signal?: AbortSignal;
}>;

export type StreamEmitter = (event: AgentStreamEvent) => void;

export type AgentService = Readonly<{
  chat(input: AgentTurnInput): Promise<AgentChatResponse>;
  chatStream(input: AgentTurnInput, emit: StreamEmitter): Promise<AgentChatResponse>;
  createConversation(user: Identity, title?: string): Promise<AgentConversationDetail>;
  listConversations(user: Identity, limit?: number): Promise<readonly AgentConversationSummary[]>;
  getConversation(user: Identity, conversationId: string): Promise<AgentConversationDetail | null>;
  deleteConversation(user: Identity, conversationId: string): Promise<boolean>;
}>;

export type ModelRunnerResult = {
  text: string;
  stepsCount: number;
  ttftMs: number | null;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
};

export type ModelRunner = (params: {
  model: string;
  apiKey: string;
  instructions: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  tools: ToolSet;
  maxSteps: number;
  abortSignal: AbortSignal;
  stream: boolean;
  shouldStop?: () => boolean;
  onTextDelta?: (delta: string) => void;
}) => Promise<ModelRunnerResult>;

export async function consumeModelFullStream(
  fullStream: AsyncIterable<{ type: string; text?: string; error?: unknown }>,
  onTextDelta?: (delta: string) => void,
): Promise<{ text: string; ttftMs: number | null }> {
  const start = performance.now();
  let ttftMs: number | null = null;
  let accumulated = "";
  for await (const part of fullStream) {
    if (part.type === "error") {
      throw part.error instanceof Error ? part.error : new Error(String(part.error));
    }
    if (part.type === "text-delta" && part.text) {
      if (ttftMs === null) ttftMs = Math.round(performance.now() - start);
      accumulated += part.text;
      onTextDelta?.(part.text);
    }
    // Explicitly ignore reasoning/thought-signature parts so private reasoning is never exposed.
  }
  return { text: accumulated, ttftMs };
}

const defaultModelRunner: ModelRunner = async ({
  model,
  apiKey,
  instructions,
  messages,
  tools,
  maxSteps,
  abortSignal,
  stream,
  shouldStop,
  onTextDelta,
}) => {
  const google = createGoogleGenerativeAI({ apiKey });
  const stopWhen = shouldStop ? [isStepCount(maxSteps), () => shouldStop()] : isStepCount(maxSteps);
  // maxRetries: 0 prevents AI SDK default exponential backoff (maxRetries: 2) from silently
  // burning the shared 60s turn budget on Gemini 429/5xx errors and masquerading as AGENT_TIMEOUT.
  if (stream) {
    const result = streamText({
      model: google(model),
      instructions,
      messages,
      tools,
      stopWhen,
      maxRetries: 0,
      abortSignal,
    });
    const { text: accumulated, ttftMs } = await consumeModelFullStream(
      result.fullStream,
      onTextDelta,
    );
    const [usage, steps] = await Promise.all([result.totalUsage, result.steps]);
    return {
      text: accumulated,
      stepsCount: steps.length,
      ttftMs,
      usage: {
        inputTokens: usage.inputTokens ?? null,
        outputTokens: usage.outputTokens ?? null,
        totalTokens: usage.totalTokens ?? null,
      },
    };
  }
  const result = await generateText({
    model: google(model),
    instructions,
    messages,
    tools,
    stopWhen,
    maxRetries: 0,
    abortSignal,
  });
  return {
    text: result.text,
    stepsCount: result.steps.length,
    ttftMs: null,
    usage: {
      inputTokens: result.totalUsage.inputTokens ?? null,
      outputTokens: result.totalUsage.outputTokens ?? null,
      totalTokens: result.totalUsage.totalTokens ?? null,
    },
  };
};

function stripConfirmationDigest(
  pending: AgentPendingCheckout | null,
): Omit<AgentPendingCheckout, "confirmationDigest"> | null {
  if (!pending) return null;
  const { confirmationDigest: _digest, ...publicPending } = pending;
  void _digest;
  return publicPending;
}

function summarizeToolCall(
  name: string,
  ok: boolean,
  blocked: boolean,
  errorCode: string | null,
  structured: Record<string, unknown> | null,
): string {
  if (blocked)
    return `Blocked ${name} pending explicit user confirmation (${errorCode ?? "POLICY"}).`;
  if (!ok) return `${name} failed (${errorCode ?? "ERROR"}).`;
  if (name === "search_restaurants" && structured?.pagination) {
    const total = (structured.pagination as { total?: unknown }).total;
    return `Found ${typeof total === "number" ? total : "matching"} restaurant(s).`;
  }
  if (name === "get_menu" && structured?.pagination) {
    const total = (structured.pagination as { total?: unknown }).total;
    return `Loaded ${typeof total === "number" ? total : "matching"} menu item(s).`;
  }
  if ((name === "add_to_cart" || name === "view_cart") && structured) {
    const version = structured.version;
    const total = structured.total;
    if (typeof version === "number" && typeof total === "number") {
      return `Cart v${version}, INR ${total}.`;
    }
  }
  if (name === "preview_order" && structured) {
    const total = structured.total;
    return `Preview ready (INR ${typeof total === "number" ? total : "?"}, confirmation held server-side).`;
  }
  if (name === "place_order" && structured && typeof structured.status === "string") {
    return `Order placed (${structured.status}).`;
  }
  if (name === "track_order" && structured && typeof structured.status === "string") {
    return `Order status: ${structured.status}.`;
  }
  if (name === "cancel_order" && structured && typeof structured.status === "string") {
    return `Order cancelled (${structured.status}).`;
  }
  return `${name} succeeded.`;
}

function isUnexpired(iso: string): boolean {
  return new Date(iso).getTime() > Date.now();
}

function buildCartEditIdempotencyKey(
  userId: string,
  conversationId: string,
  turnId: string,
  index: number,
  canonicalArgs: string,
): string {
  const hash = createHash("sha256")
    .update(`cart:${userId}:${conversationId}:${turnId}:${index}:${canonicalArgs}`)
    .digest("hex")
    .slice(0, 40);
  return `agt-${hash}`;
}

function formatTerminalBusinessReply(
  errorCode: string,
  errorMessage: string | null,
  details: Record<string, unknown> | null,
  cartSnapshot?: Record<string, unknown> | null,
): string {
  if (errorCode === "EXPLICIT_BUDGET_EXCEEDED") {
    const proposedTotal =
      typeof details?.proposedTotal === "number" ? details.proposedTotal : undefined;
    const explicitBudget =
      typeof details?.explicitBudget === "number" ? details.explicitBudget : undefined;
    const currentTotal = typeof cartSnapshot?.total === "number" ? cartSnapshot.total : undefined;
    const currentVersion =
      typeof cartSnapshot?.version === "number" ? cartSnapshot.version : undefined;
    const items = Array.isArray(cartSnapshot?.items) ? cartSnapshot.items : [];
    const single =
      items.length === 1 && items[0] && typeof items[0] === "object"
        ? (items[0] as Record<string, unknown>)
        : null;
    const parts: string[] = [];
    if (proposedTotal !== undefined && explicitBudget !== undefined) {
      parts.push(
        `I could not update the quantity because the proposed total of INR ${proposedTotal} exceeds your explicit order budget of INR ${explicitBudget}.`,
      );
    } else {
      parts.push(errorMessage ?? "This change exceeds your explicit order budget.");
    }
    if (single && currentTotal !== undefined && currentVersion !== undefined) {
      parts.push(
        `Your cart remains unchanged: ${String(single.dishId ?? "item")} x ${String(single.quantity ?? "?")} (INR ${currentTotal}, Cart v${currentVersion}).`,
      );
    } else {
      parts.push("Your cart remains unchanged.");
    }
    return parts.join(" ");
  }
  if (errorCode === "CART_RESTAURANT_CONFLICT") {
    const restObj =
      cartSnapshot?.restaurant && typeof cartSnapshot.restaurant === "object"
        ? (cartSnapshot.restaurant as Record<string, unknown>)
        : null;
    const restName =
      typeof restObj?.name === "string" && restObj.name.trim()
        ? restObj.name.trim()
        : typeof details?.existingRestaurantName === "string" &&
            details.existingRestaurantName.trim()
          ? details.existingRestaurantName.trim()
          : null;
    return restName
      ? `Your cart already contains items from ${restName}. Would you like me to remove them and add this item instead?`
      : "Your cart already contains items from another restaurant. Would you like me to remove them and add this item instead?";
  }
  return `I could not complete that action (${errorCode}): ${errorMessage ?? "Please review your cart and restrictions."} Your cart remains unchanged.`;
}

function logTurnMetrics(payload: Record<string, unknown>) {
  console.info(JSON.stringify({ event: "agent_turn", ...payload }));
}

function sanitizeErrorSnippet(raw: string): string {
  return redactSensitiveText(raw)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDACTED]")
    .replace(/key=[A-Za-z0-9._-]+/gi, "key=[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export function classifyProviderError(error: unknown): {
  errorName: string;
  httpStatus: number | null;
  providerCode: string | null;
  errorMessage: string;
  isRateLimited: boolean;
} {
  let errorName = "UnknownError";
  let httpStatus: number | null = null;
  let providerCode: string | null = null;
  let rawMessage = "";

  const candidates: unknown[] = [];
  if (error !== null && error !== undefined) candidates.push(error);
  if (error && typeof error === "object") {
    const rec = error as Record<string, unknown>;
    if (typeof rec.name === "string" && rec.name.trim()) errorName = rec.name.trim().slice(0, 64);
    if (typeof rec.message === "string") rawMessage = rec.message;
    if (rec.cause && typeof rec.cause === "object") candidates.push(rec.cause);
    if (rec.data && typeof rec.data === "object") candidates.push(rec.data);
  } else if (typeof error === "string") {
    rawMessage = error;
  }

  for (const cand of candidates) {
    if (!cand || typeof cand !== "object") continue;
    const rec = cand as Record<string, unknown>;
    if (httpStatus === null) {
      const s = rec.statusCode ?? rec.status;
      if (typeof s === "number" && Number.isInteger(s) && s >= 100 && s <= 599) {
        httpStatus = s;
      }
    }
    if (providerCode === null) {
      const nestedErr =
        rec.error && typeof rec.error === "object" ? (rec.error as Record<string, unknown>) : null;
      const code = nestedErr?.status ?? nestedErr?.code ?? rec.code;
      if (typeof code === "string" && /^[A-Z][A-Z0-9_]{1,48}$/.test(code.trim())) {
        providerCode = code.trim();
      }
    }
    if (!providerCode && typeof rec.responseBody === "string") {
      try {
        const parsed = JSON.parse(rec.responseBody) as {
          error?: { status?: unknown; code?: unknown };
        };
        const st = parsed?.error?.status;
        if (typeof st === "string" && /^[A-Z][A-Z0-9_]{1,48}$/.test(st)) {
          providerCode = st;
        }
        if (httpStatus === null && typeof parsed?.error?.code === "number") {
          httpStatus = parsed.error.code;
        }
      } catch {
        // Ignore non-JSON response bodies.
      }
    }
  }

  const errorMessage = sanitizeErrorSnippet(rawMessage || "Provider call failed");
  const isRateLimited =
    httpStatus === 429 ||
    providerCode === "RESOURCE_EXHAUSTED" ||
    /\bRESOURCE_EXHAUSTED\b|\b429\b|rate[ -]?limit|quota exceeded/i.test(rawMessage);

  return { errorName, httpStatus, providerCode, errorMessage, isRateLimited };
}

function clonePendingCheckoutFromPreview(
  structured: Record<string, unknown>,
  confirmationId: string,
): AgentPendingCheckout | null {
  if (
    typeof structured.cartVersion !== "number" ||
    typeof structured.total !== "number" ||
    typeof structured.subtotal !== "number" ||
    typeof structured.deliveryFee !== "number" ||
    typeof structured.etaMinutes !== "number" ||
    typeof structured.expiresAt !== "string" ||
    typeof structured.requiresHighValueApproval !== "boolean" ||
    !structured.restaurant ||
    !Array.isArray(structured.items)
  ) {
    return null;
  }
  const rest = structured.restaurant as { id?: unknown; name?: unknown };
  if (typeof rest.id !== "string" || typeof rest.name !== "string") return null;
  const items = structured.items
    .filter((i): i is Record<string, unknown> => Boolean(i) && typeof i === "object")
    .map((i) => ({
      dishId: String(i.dishId ?? ""),
      name: String(i.name ?? i.dishId ?? ""),
      quantity: Number(i.quantity ?? 1),
      unitPrice: Number(i.unitPrice ?? 0),
      subtotal: Number(i.subtotal ?? 0),
    }))
    .filter((i) => i.dishId && i.quantity >= 1);
  if (items.length === 0) return null;
  const warnings = Array.isArray(structured.warnings)
    ? structured.warnings
        .filter((w): w is Record<string, unknown> => Boolean(w) && typeof w === "object")
        .map((w) => ({
          code: String(w.code ?? "WARNING"),
          ...(typeof w.dishId === "string" ? { dishId: w.dishId } : {}),
        }))
    : [];
  return {
    confirmationDigest: digest(confirmationId),
    cartVersion: structured.cartVersion,
    restaurantId: rest.id,
    restaurantName: rest.name.slice(0, 120),
    items,
    subtotal: structured.subtotal,
    deliveryFee: structured.deliveryFee,
    total: structured.total,
    etaMinutes: structured.etaMinutes,
    requiresHighValueApproval: structured.requiresHighValueApproval,
    expiresAt: structured.expiresAt,
    warnings,
    status: "pending",
  };
}

export function createAgentService(
  config: AgentConfig,
  deps: {
    connectMcp?: typeof connectTwiggyMcpClient;
    delegations?: DelegationStore;
    conversations?: ConversationStore;
    vault?: ConfirmationVault;
    runModel?: ModelRunner;
    preferences?: Pick<PreferenceMemoryService, "get">;
    loadProfile?: (user: Identity) => Promise<Profile | "city" | "unserviceable" | null>;
  } = {},
): AgentService {
  const connectMcp = deps.connectMcp ?? connectTwiggyMcpClient;
  const delegations = deps.delegations ?? delegationStore;
  const conversations = deps.conversations ?? defaultConversationStore;
  const vault = deps.vault ?? defaultConfirmationVault;
  const runModel = deps.runModel ?? defaultModelRunner;
  const preferences = deps.preferences;
  const loadProfile = deps.loadProfile;
  // Cache immutable verified 8-tool schemas per MCP endpoint; auth/revocation STILL runs live per request.
  let cachedToolSchemas: { endpoint: string; tools: readonly DiscoveredMcpTool[] } | null = null;

  async function resolveMcpCredential(
    user: Identity,
    evaluationBearer?: string,
  ): Promise<{ bearer: string; delegationHashToRevoke: string | null }> {
    if (user.kind === "registered") {
      try {
        const issued = await delegations.issue(user, {
          audience: MCP_AUDIENCE,
          scope: MCP_DEFAULT_SCOPE,
          ttlSeconds: config.delegationTtlSeconds,
        });
        return { bearer: issued.token, delegationHashToRevoke: delegationDigest(issued.token) };
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "P2021") {
          throw new AgentServiceError(
            503,
            "DELEGATION_MIGRATION_REQUIRED",
            "Registered-user MCP delegation table is not yet deployed.",
          );
        }
        throw new AgentServiceError(
          503,
          "DELEGATION_UNAVAILABLE",
          "Unable to issue short-lived MCP delegation credential.",
        );
      }
    }
    if (!evaluationBearer) {
      throw new AgentServiceError(
        401,
        "UNAUTHORIZED",
        "Missing server-held evaluation credential.",
      );
    }
    return { bearer: evaluationBearer, delegationHashToRevoke: null };
  }

  async function executeTurn(
    input: AgentTurnInput,
    stream: boolean,
    emit: StreamEmitter,
  ): Promise<AgentChatResponse> {
    const { user, request, evaluationBearer, signal } = input;
    const startTotal = performance.now();
    if (!config.apiKey && !deps.runModel) {
      throw new AgentServiceError(
        503,
        "AGENT_NOT_CONFIGURED",
        "Gemini API key is not configured on the server.",
      );
    }
    if (signal?.aborted) {
      throw new AgentServiceError(409, "CANCELLED", "Request cancelled.");
    }

    // Resolve or create owner-scoped conversation. Never accept foreign conversation IDs.
    const convLoadStart = performance.now();
    let conv: StoredConversation;
    try {
      if (request.conversationId) {
        const existing = await conversations.get(user, request.conversationId);
        if (!existing) {
          throw new AgentServiceError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
        }
        conv = existing;
      } else {
        conv = await conversations.create(user, request.message.slice(0, 60));
      }
    } catch (error) {
      if (error instanceof AgentServiceError) throw error;
      if (error instanceof ConversationStorageError) {
        throw new AgentServiceError(503, error.code, error.message);
      }
      throw error;
    }
    const convLoadMs = Math.round(performance.now() - convLoadStart);

    emit({ type: "conversation", conversationId: conv.id, persistence: conv.persistence });

    return withConversationLock(`${user.id}:${conv.id}`, async ({ wasContended }) => {
      const turnId = randomUUID();
      // Only reload when another turn was queued ahead on this conversation lock.
      const freshConv = wasContended ? ((await conversations.get(user, conv.id)) ?? conv) : conv;
      const ctx: AgentConversationContext = agentConversationContextSchema.parse(freshConv.context);
      const pendingCheckout =
        ctx.pendingCheckout && isUnexpired(ctx.pendingCheckout.expiresAt)
          ? ctx.pendingCheckout
          : null;
      const pendingCancellation =
        ctx.pendingCancellation && isUnexpired(ctx.pendingCancellation.expiresAt)
          ? ctx.pendingCancellation
          : null;
      if (ctx.pendingCheckout && !pendingCheckout) {
        vault.delete(user.id, conv.id, ctx.pendingCheckout.confirmationDigest);
      }
      const nextContext: AgentConversationContext = {
        ...ctx,
        pendingCheckout,
        pendingCancellation,
      };

      const toolCalls: AgentToolTrace[] = [];
      const blockedActions: string[] = [];
      let mcpMs = 0;
      let delegationMs = 0;
      let mcpConnectMs = 0;
      let mcpToolMs = 0;
      let updatedRecommendations = false;

      const finishTurn = async (
        replyText: string,
        opts: {
          steps: number;
          geminiMs: number;
          ttftMs: number | null;
          usage: AgentChatResponse["usage"];
          alreadyStreamed?: boolean;
        },
      ): Promise<AgentChatResponse> => {
        const redacted = redactSensitiveText(replyText).trim();
        const allergenCheck = sanitizeAllergenSafetyClaims(redacted);
        const formatted = formatUtcTimestampsForCustomer(allergenCheck.text);
        const finalReply =
          formatted ||
          "I could not generate a complete answer for that request. Please try rephrasing.";
        if (opts.alreadyStreamed && allergenCheck.caveatAppended) {
          emit({ type: "text_delta", delta: allergenCheck.caveatAppended });
        }
        if (updatedRecommendations && nextContext.lastRecommendations.length > 0) {
          nextContext.lastRecommendations = reconcileRecommendationsWithReply(
            nextContext.lastRecommendations,
            finalReply,
          );
          emit({ type: "recommendations", items: nextContext.lastRecommendations });
        }
        const convSaveStart = performance.now();
        const assistantMetadata = {
          toolCalls: toolCalls.map((t) => ({
            tool: t.tool,
            status: t.status,
            durationMs: t.durationMs,
          })),
          blockedActions,
        };
        if (conversations.saveTurn) {
          await conversations.saveTurn(user, conv.id, {
            userMessage: request.message,
            assistantMessage: finalReply,
            assistantMetadata,
            context: nextContext,
            title: request.message.slice(0, 60),
          });
        } else {
          await conversations.appendMessage(user, conv.id, "user", request.message);
          await conversations.appendMessage(
            user,
            conv.id,
            "assistant",
            finalReply,
            assistantMetadata,
          );
          await conversations.updateContext(
            user,
            conv.id,
            nextContext,
            request.message.slice(0, 60),
          );
        }
        const convSaveMs = Math.round(performance.now() - convSaveStart);
        const totalMs = Math.round(performance.now() - startTotal);
        const response = agentChatResponseSchema.parse({
          reply: finalReply,
          model: config.model,
          conversationId: conv.id,
          persistence: conv.persistence,
          toolCalls,
          blockedActions,
          usage: opts.usage,
          timings: {
            totalMs,
            geminiMs: opts.geminiMs,
            mcpMs,
            ttftMs: opts.ttftMs,
            convLoadMs,
            convSaveMs,
            delegationMs,
            mcpConnectMs,
            mcpToolMs,
          },
          steps: opts.steps,
          pendingCheckout: stripConfirmationDigest(nextContext.pendingCheckout),
          pendingCancellation: nextContext.pendingCancellation,
          ...(nextContext.lastRecommendations.length > 0
            ? { recommendations: nextContext.lastRecommendations }
            : {}),
        });
        logTurnMetrics({
          status: "ok",
          stream,
          steps: response.steps,
          tools: toolCalls.map(
            (t) => `${t.tool}:${t.status}${t.errorCode ? `:${t.errorCode}` : ""}`,
          ),
          timings: response.timings,
          totalTokens: response.usage.totalTokens,
        });
        emit({
          type: "metadata",
          model: response.model,
          steps: response.steps,
          usage: response.usage,
          timings: response.timings,
          blockedActions: response.blockedActions,
        });
        emit({ type: "done", conversationId: conv.id, reply: response.reply });
        return response;
      };

      const emitTextReply = (text: string) => {
        if (stream && text) emit({ type: "text_delta", delta: text });
      };

      // --- Deterministic Checkout Confirmation State Machine (NO model autonomy) ---
      const checkoutIntent = pendingCheckout
        ? classifyCheckoutConfirmation(request.message)
        : "none";
      const cancelIntent = pendingCancellation
        ? classifyCancellationConfirmation(request.message)
        : "none";

      if (pendingCheckout && checkoutIntent === "negative") {
        vault.delete(user.id, conv.id, pendingCheckout.confirmationDigest);
        nextContext.pendingCheckout = null;
        const msg = "Okay, I have cancelled this order preview. No order was placed.";
        emitTextReply(msg);
        return finishTurn(msg, {
          steps: 0,
          geminiMs: 0,
          ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        });
      }

      if (pendingCancellation && cancelIntent === "negative") {
        nextContext.pendingCancellation = null;
        const msg = "Okay, your order will not be cancelled.";
        emitTextReply(msg);
        return finishTurn(msg, {
          steps: 0,
          geminiMs: 0,
          ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        });
      }

      // Refuse ambiguous dual-pending confirmations deterministically.
      if (
        pendingCheckout &&
        pendingCancellation &&
        (checkoutIntent === "affirmative" || cancelIntent === "affirmative")
      ) {
        const msg =
          "You have both a pending order preview and a pending cancellation. Please specify whether you want to confirm placing the new order or cancelling the existing order.";
        emitTextReply(msg);
        return finishTurn(msg, {
          steps: 0,
          geminiMs: 0,
          ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        });
      }

      // Authorized checkout placement (EXACTLY ONE valid pending confirmation + unambiguous affirmative).
      if (pendingCheckout && checkoutIntent === "affirmative" && !pendingCancellation) {
        const activePending = pendingCheckout;
        const rawConfirmationId = vault.get(user.id, conv.id, activePending.confirmationDigest);
        if (!rawConfirmationId) {
          nextContext.pendingCheckout = null;
          const msg =
            "This order preview has expired or is no longer available. Please ask me to generate a fresh order preview before placing your order.";
          emitTextReply(msg);
          return finishTurn(msg, {
            steps: 0,
            geminiMs: 0,
            ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          });
        }
        if (activePending.requiresHighValueApproval && user.kind === "evaluation") {
          const msg =
            "This order exceeds INR 2,000 and requires independent human approval. Evaluation bearer-only sessions cannot self-approve high-value orders.";
          emit({
            type: "high_value_approval_required",
            approvalUrl: null,
            total: activePending.total,
            expiresAt: activePending.expiresAt,
            allowed: false,
            message: msg,
          });
          emitTextReply(msg);
          return finishTurn(msg, {
            steps: 0,
            geminiMs: 0,
            ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          });
        }
        const cred = await resolveMcpCredential(user, evaluationBearer);
        let client: TwiggyMcpClient | null = null;
        try {
          const cStart = performance.now();
          client = await connectMcp({
            endpoint: config.mcpUrl,
            bearerToken: cred.bearer,
            timeoutMs: config.mcpTimeoutMs,
            signal,
          });
          mcpMs += Math.round(performance.now() - cStart);
          emit({
            type: "tool_started",
            tool: "place_order",
            label: friendlyToolLabel("place_order"),
          });
          const idempotencyKey = checkoutIdempotencyKey(
            user.id,
            conv.id,
            activePending.confirmationDigest,
          );
          const result = await client.callTool(
            "place_order",
            { confirmationId: rawConfirmationId, idempotencyKey },
            { signal, timeoutMs: config.mcpTimeoutMs },
          );
          mcpMs += result.durationMs;
          const summary = summarizeToolCall(
            "place_order",
            result.ok,
            false,
            result.errorCode,
            result.structuredContent,
          );
          toolCalls.push({
            tool: "place_order",
            status: result.ok ? "ok" : "error",
            durationMs: result.durationMs,
            ...(result.errorCode ? { errorCode: result.errorCode } : {}),
            summary,
          });
          if (result.ok && result.structuredContent) {
            vault.delete(user.id, conv.id, activePending.confirmationDigest);
            nextContext.pendingCheckout = null;
            nextContext.lastCartVersion = undefined;
            const orderId = String(result.structuredContent.orderId ?? "");
            const placedAt = String(result.structuredContent.placedAt ?? new Date().toISOString());
            const total = Number(result.structuredContent.total ?? activePending.total);
            const etaMinutes = Number(
              result.structuredContent.etaMinutes ?? activePending.etaMinutes,
            );
            if (orderId) nextContext.lastOrderId = orderId;
            emit({
              type: "tool_completed",
              tool: "place_order",
              durationMs: result.durationMs,
              summary,
            });
            if (orderId) {
              emit({
                type: "order_placed",
                orderId,
                status: "PLACED",
                total,
                etaMinutes,
                placedAt,
              });
            }
            const msg = `Your simulated order is placed! Order ID: ${orderId}. Total: INR ${total}. Estimated delivery: ${etaMinutes} min.`;
            emitTextReply(msg);
            return finishTurn(msg, {
              steps: 0,
              geminiMs: 0,
              ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
              usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
            });
          }
          emit({
            type: "tool_failed",
            tool: "place_order",
            durationMs: result.durationMs,
            errorCode: result.errorCode ?? "ORDER_ERROR",
            summary,
            blocked: false,
          });
          if (result.errorCode === "HIGH_VALUE_APPROVAL_REQUIRED") {
            const msg =
              "Independent approval is required above INR 2,000 before placing this order. Please complete verification on /approve (never share passwords in chat), then confirm again.";
            emit({
              type: "high_value_approval_required",
              approvalUrl: user.kind === "registered" ? "/approve" : null,
              total: activePending.total,
              expiresAt: activePending.expiresAt,
              allowed: user.kind === "registered",
              message: msg,
            });
            emitTextReply(msg);
            return finishTurn(msg, {
              steps: 0,
              geminiMs: 0,
              ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
              usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
            });
          }
          vault.delete(user.id, conv.id, activePending.confirmationDigest);
          nextContext.pendingCheckout = null;
          const msg = `Order could not be placed (${result.errorCode ?? "ERROR"}): ${result.errorMessage ?? "Please review a fresh order preview."}`;
          emitTextReply(msg);
          return finishTurn(msg, {
            steps: 0,
            geminiMs: 0,
            ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          });
        } finally {
          if (client) await client.close();
          if (cred.delegationHashToRevoke) {
            await delegations.revoke(cred.delegationHashToRevoke).catch(() => {});
          }
        }
      }

      // Authorized order cancellation (EXACTLY ONE valid pending cancellation + unambiguous affirmative).
      if (pendingCancellation && cancelIntent === "affirmative" && !pendingCheckout) {
        const activeCancel = pendingCancellation;
        const cred = await resolveMcpCredential(user, evaluationBearer);
        let client: TwiggyMcpClient | null = null;
        try {
          const cStart = performance.now();
          client = await connectMcp({
            endpoint: config.mcpUrl,
            bearerToken: cred.bearer,
            timeoutMs: config.mcpTimeoutMs,
            signal,
          });
          mcpMs += Math.round(performance.now() - cStart);
          emit({
            type: "tool_started",
            tool: "cancel_order",
            label: friendlyToolLabel("cancel_order"),
          });
          const result = await client.callTool(
            "cancel_order",
            {
              orderId: activeCancel.orderId,
              idempotencyKey: cancelIdempotencyKey(user.id, conv.id, activeCancel.orderId),
            },
            { signal, timeoutMs: config.mcpTimeoutMs },
          );
          mcpMs += result.durationMs;
          const summary = summarizeToolCall(
            "cancel_order",
            result.ok,
            false,
            result.errorCode,
            result.structuredContent,
          );
          toolCalls.push({
            tool: "cancel_order",
            status: result.ok ? "ok" : "error",
            durationMs: result.durationMs,
            ...(result.errorCode ? { errorCode: result.errorCode } : {}),
            summary,
          });
          nextContext.pendingCancellation = null;
          if (result.ok && result.structuredContent) {
            const previousStatus =
              result.structuredContent.previousStatus === "ACCEPTED" ? "ACCEPTED" : "PLACED";
            const cancelledAt = String(
              result.structuredContent.cancelledAt ?? new Date().toISOString(),
            );
            emit({
              type: "tool_completed",
              tool: "cancel_order",
              durationMs: result.durationMs,
              summary,
            });
            emit({
              type: "order_cancelled",
              orderId: activeCancel.orderId,
              previousStatus,
              status: "CANCELLED",
              cancelledAt,
              simulated: true,
            });
            const msg = `Your simulated order ${activeCancel.orderId} has been cancelled (from ${previousStatus} to CANCELLED). No real payment or refund was processed.`;
            emitTextReply(msg);
            return finishTurn(msg, {
              steps: 0,
              geminiMs: 0,
              ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
              usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
            });
          }
          emit({
            type: "tool_failed",
            tool: "cancel_order",
            durationMs: result.durationMs,
            errorCode: result.errorCode ?? "CANCEL_ERROR",
            summary,
            blocked: false,
          });
          const msg = `Order could not be cancelled (${result.errorCode ?? "ERROR"}): ${result.errorMessage ?? "Check the current order status."}`;
          emitTextReply(msg);
          return finishTurn(msg, {
            steps: 0,
            geminiMs: 0,
            ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          });
        } finally {
          if (client) await client.close();
          if (cred.delegationHashToRevoke) {
            await delegations.revoke(cred.delegationHashToRevoke).catch(() => {});
          }
        }
      }

      // Guard against stale/duplicate affirmative confirmations after an order was already placed or preview expired.
      if (
        !pendingCheckout &&
        !pendingCancellation &&
        classifyCheckoutConfirmation(request.message) === "affirmative"
      ) {
        const msg = nextContext.lastOrderId
          ? `There is no pending order preview to confirm. Your most recent order is ${nextContext.lastOrderId}. No new order was placed.`
          : "There is no pending order preview to confirm. Please ask for an order preview first.";
        emitTextReply(msg);
        return finishTurn(msg, {
          steps: 0,
          geminiMs: 0,
          ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        });
      }

      // --- Standard Gemini-to-MCP Tool Loop (place_order & cancel_order ALWAYS blocked) ---
      const delStart = performance.now();
      const cred = await resolveMcpCredential(user, evaluationBearer);
      delegationMs = Math.round(performance.now() - delStart);
      const controller = new AbortController();
      const onCallerAbort = () => controller.abort();
      signal?.addEventListener("abort", onCallerAbort, { once: true });
      const timeoutHandle = setTimeout(
        () => controller.abort(new Error("Agent timeout")),
        config.timeoutMs,
      ).unref();

      let mcpClient: TwiggyMcpClient | null = null;
      let lastObservedCart: Record<string, unknown> | null = null;
      let mutatingToolInFlight: "add_to_cart" | "place_order" | "cancel_order" | null = null;
      let mutatingOutcomeUncertain = false;
      let toolCallCounter = 0;
      const failedToolCalls = new Set<string>();
      let terminalBusinessReply: string | null = null;

      try {
        const mcpConnectStart = performance.now();
        const cached =
          cachedToolSchemas && cachedToolSchemas.endpoint === config.mcpUrl
            ? cachedToolSchemas.tools
            : undefined;
        mcpClient = await connectMcp({
          endpoint: config.mcpUrl,
          bearerToken: cred.bearer,
          timeoutMs: config.mcpTimeoutMs,
          signal: controller.signal,
          ...(cached ? { cachedTools: cached } : {}),
        });
        if (!cached && mcpClient.tools.length === 8) {
          cachedToolSchemas = { endpoint: config.mcpUrl, tools: mcpClient.tools };
        }
        mcpConnectMs = Math.round(performance.now() - mcpConnectStart);

        const activeClient = mcpClient;

        // Deterministic fast-path for unambiguous single-item quantity follow-ups
        // (e.g. "Make it two.", "Quantity 2 kar do"): executes genuine authenticated MCP
        // view_cart + add_to_cart(action:"set") without unnecessary Gemini round trips.
        const simpleQtyIntent = parseSimpleQuantityDelta(request.message);
        if (simpleQtyIntent !== null && !pendingCheckout && !pendingCancellation) {
          emit({ type: "tool_started", tool: "view_cart", label: friendlyToolLabel("view_cart") });
          const viewRes = await activeClient.callTool(
            "view_cart",
            {},
            { signal: controller.signal, timeoutMs: config.mcpTimeoutMs },
          );
          mcpToolMs += viewRes.durationMs;
          const viewSummary = summarizeToolCall(
            "view_cart",
            viewRes.ok,
            false,
            viewRes.errorCode,
            viewRes.structuredContent,
          );
          toolCalls.push({
            tool: "view_cart",
            status: viewRes.ok ? "ok" : "error",
            durationMs: viewRes.durationMs,
            ...(viewRes.errorCode ? { errorCode: viewRes.errorCode } : {}),
            summary: viewSummary,
          });
          if (viewRes.ok && viewRes.structuredContent) {
            emit({
              type: "tool_completed",
              tool: "view_cart",
              durationMs: viewRes.durationMs,
              summary: viewSummary,
            });
            lastObservedCart = viewRes.structuredContent;
            if (typeof viewRes.structuredContent.version === "number") {
              nextContext.lastCartVersion = viewRes.structuredContent.version;
            }
            const items = Array.isArray(viewRes.structuredContent.items)
              ? viewRes.structuredContent.items
              : [];
            if (
              items.length === 1 &&
              items[0] &&
              typeof items[0] === "object" &&
              typeof (items[0] as Record<string, unknown>).dishId === "string" &&
              typeof viewRes.structuredContent.version === "number"
            ) {
              const singleItem = items[0] as Record<string, unknown>;
              const dishId = String(singleItem.dishId);
              const currentQty =
                typeof singleItem.quantity === "number" && Number.isInteger(singleItem.quantity)
                  ? singleItem.quantity
                  : 1;
              const simpleQty =
                simpleQtyIntent.mode === "increment"
                  ? currentQty + simpleQtyIntent.delta
                  : simpleQtyIntent.quantity;
              const expectedVersion =
                request.expectedCartVersion ?? viewRes.structuredContent.version;
              const setArgs: Record<string, unknown> = {
                action: "set",
                dishId,
                quantity: simpleQty,
                expectedVersion,
              };
              setArgs.idempotencyKey = buildCartEditIdempotencyKey(
                user.id,
                conv.id,
                turnId,
                toolCallCounter++,
                canonicalToolArgsKey("add_to_cart", setArgs),
              );
              emit({
                type: "tool_started",
                tool: "add_to_cart",
                label: friendlyToolLabel("add_to_cart"),
              });
              mutatingToolInFlight = "add_to_cart";
              const setRes = await activeClient.callTool("add_to_cart", setArgs, {
                signal: controller.signal,
                timeoutMs: config.mcpTimeoutMs,
              });
              mcpToolMs += setRes.durationMs;
              mcpMs = mcpConnectMs + mcpToolMs;
              if (setRes.errorCode === "MCP_TIMEOUT_OR_CANCELLED") {
                mutatingOutcomeUncertain = true;
                throw new McpClientError(
                  "MCP_TIMEOUT_OR_CANCELLED",
                  "MCP tool execution timed out or was cancelled.",
                  504,
                );
              }
              mutatingToolInFlight = null;
              const setSummary = summarizeToolCall(
                "add_to_cart",
                setRes.ok,
                false,
                setRes.errorCode,
                setRes.structuredContent,
              );
              toolCalls.push({
                tool: "add_to_cart",
                status: setRes.ok ? "ok" : "error",
                durationMs: setRes.durationMs,
                ...(setRes.errorCode ? { errorCode: setRes.errorCode } : {}),
                summary: setSummary,
              });
              if (setRes.ok && setRes.structuredContent) {
                emit({
                  type: "tool_completed",
                  tool: "add_to_cart",
                  durationMs: setRes.durationMs,
                  summary: setSummary,
                });
                lastObservedCart = setRes.structuredContent;
                if (typeof setRes.structuredContent.version === "number") {
                  nextContext.lastCartVersion = setRes.structuredContent.version;
                }
                emit({
                  type: "cart_updated",
                  cart: sanitizeToolOutputForModel(setRes.structuredContent) as Record<
                    string,
                    unknown
                  >,
                });
                const updatedTotal = Number(setRes.structuredContent.total ?? 0);
                const updatedVersion = Number(setRes.structuredContent.version ?? expectedVersion);
                const explicitBudget =
                  typeof setRes.structuredContent.explicitBudget === "number"
                    ? setRes.structuredContent.explicitBudget
                    : null;
                const msg = `Updated ${String(singleItem.name ?? dishId)} (${dishId}) quantity to ${simpleQty}. Cart v${updatedVersion}, total INR ${updatedTotal}${explicitBudget !== null ? ` (explicit budget INR ${explicitBudget})` : ""}.`;
                emitTextReply(msg);
                return finishTurn(msg, {
                  steps: 0,
                  geminiMs: 0,
                  ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
                  usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
                });
              }
              emit({
                type: "tool_failed",
                tool: "add_to_cart",
                durationMs: setRes.durationMs,
                errorCode: setRes.errorCode ?? "TOOL_ERROR",
                summary: setSummary,
                blocked: false,
              });
              const msg = formatTerminalBusinessReply(
                setRes.errorCode ?? "TOOL_ERROR",
                setRes.errorMessage,
                setRes.details,
                viewRes.structuredContent,
              );
              emitTextReply(msg);
              return finishTurn(msg, {
                steps: 0,
                geminiMs: 0,
                ttftMs: stream ? Math.round(performance.now() - startTotal) : null,
                usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
              });
            }
          } else {
            emit({
              type: "tool_failed",
              tool: "view_cart",
              durationMs: viewRes.durationMs,
              errorCode: viewRes.errorCode ?? "TOOL_ERROR",
              summary: viewSummary,
              blocked: false,
            });
          }
        }

        const tools: ToolSet = {};
        for (const spec of activeClient.tools) {
          const normalizedInput = sanitizeJsonSchemaForGemini(spec.inputSchema);
          tools[spec.name] = tool({
            description: spec.description,
            inputSchema: jsonSchema<Record<string, unknown>>(normalizedInput),
            execute: async (args, execOptions) => {
              const block = checkToolAuthorization(spec.name);
              if (block.blocked) {
                blockedActions.push(spec.name);
                const summary = summarizeToolCall(spec.name, false, true, block.code, null);
                toolCalls.push({
                  tool: spec.name,
                  status: "blocked",
                  durationMs: 0,
                  errorCode: block.code,
                  summary,
                });
                emit({
                  type: "tool_failed",
                  tool: spec.name,
                  durationMs: 0,
                  errorCode: block.code,
                  summary,
                  blocked: true,
                });
                return {
                  untrusted_data: false,
                  ok: false,
                  blocked: true,
                  code: block.code,
                  message: block.message,
                };
              }
              const parsedArgs: Record<string, unknown> =
                args && typeof args === "object" && !Array.isArray(args) ? { ...args } : {};
              const canonicalKey = canonicalToolArgsKey(spec.name, parsedArgs);
              if (failedToolCalls.has(canonicalKey)) {
                return {
                  untrusted_data: false,
                  ok: false,
                  duplicate_failed_call: true,
                  error: {
                    code: "DUPLICATE_FAILED_TOOL_CALL",
                    message:
                      "This exact tool call already failed in this turn. Do not retry identical arguments; explain the error clearly to the user.",
                  },
                };
              }
              if (spec.name === "add_to_cart" && typeof parsedArgs.idempotencyKey !== "string") {
                parsedArgs.idempotencyKey = buildCartEditIdempotencyKey(
                  user.id,
                  conv.id,
                  turnId,
                  toolCallCounter++,
                  canonicalKey,
                );
              }
              emit({ type: "tool_started", tool: spec.name, label: friendlyToolLabel(spec.name) });
              if (spec.name === "add_to_cart") mutatingToolInFlight = "add_to_cart";
              const result = await activeClient.callTool(spec.name, parsedArgs, {
                signal: execOptions?.abortSignal ?? controller.signal,
                timeoutMs: config.mcpTimeoutMs,
              });
              mcpToolMs += result.durationMs;
              if (
                result.errorCode === "UNKNOWN_TOOL" ||
                result.errorCode === "MCP_INVALID_SCHEMA"
              ) {
                cachedToolSchemas = null;
              }
              if (spec.name === "add_to_cart") {
                if (result.errorCode === "MCP_TIMEOUT_OR_CANCELLED") {
                  mutatingOutcomeUncertain = true;
                } else {
                  mutatingToolInFlight = null;
                }
              }
              const summary = summarizeToolCall(
                spec.name,
                result.ok,
                false,
                result.errorCode,
                result.structuredContent,
              );
              toolCalls.push({
                tool: spec.name,
                status: result.ok ? "ok" : "error",
                durationMs: result.durationMs,
                ...(result.errorCode ? { errorCode: result.errorCode } : {}),
                summary,
              });
              if (!result.ok) {
                failedToolCalls.add(canonicalKey);
                emit({
                  type: "tool_failed",
                  tool: spec.name,
                  durationMs: result.durationMs,
                  errorCode: result.errorCode ?? "TOOL_ERROR",
                  summary,
                  blocked: false,
                });
                if (result.errorCode && TERMINAL_BUSINESS_ERROR_CODES.has(result.errorCode)) {
                  terminalBusinessReply = formatTerminalBusinessReply(
                    result.errorCode,
                    result.errorMessage,
                    result.details,
                    lastObservedCart,
                  );
                }
                return {
                  untrusted_data: true,
                  ok: false,
                  error: {
                    code: result.errorCode,
                    message: result.errorMessage,
                    ...(result.details ? { details: result.details } : {}),
                  },
                };
              }

              emit({
                type: "tool_completed",
                tool: spec.name,
                durationMs: result.durationMs,
                summary,
              });

              const structured = result.structuredContent;
              if (structured) {
                if (spec.name === "search_restaurants" || spec.name === "get_menu") {
                  const recs = extractRecommendationsFromToolResult(spec.name, structured);
                  if (recs.length > 0) {
                    nextContext.lastRecommendations = recs;
                    updatedRecommendations = true;
                  }
                } else if (spec.name === "add_to_cart" || spec.name === "view_cart") {
                  lastObservedCart = structured;
                  if (typeof structured.version === "number") {
                    nextContext.lastCartVersion = structured.version;
                  }
                  // Any cart mutation invalidates any prior pending checkout preview.
                  if (spec.name === "add_to_cart" && nextContext.pendingCheckout) {
                    vault.delete(user.id, conv.id, nextContext.pendingCheckout.confirmationDigest);
                    nextContext.pendingCheckout = null;
                  }
                  emit({
                    type: "cart_updated",
                    cart: sanitizeToolOutputForModel(structured) as Record<string, unknown>,
                  });
                } else if (spec.name === "preview_order") {
                  const rawConf =
                    typeof structured.confirmationId === "string"
                      ? structured.confirmationId
                      : null;
                  if (rawConf) {
                    const previewState = clonePendingCheckoutFromPreview(structured, rawConf);
                    if (previewState) {
                      if (nextContext.pendingCheckout) {
                        vault.delete(
                          user.id,
                          conv.id,
                          nextContext.pendingCheckout.confirmationDigest,
                        );
                      }
                      vault.put(
                        user.id,
                        conv.id,
                        previewState.confirmationDigest,
                        rawConf,
                        previewState.expiresAt,
                      );
                      nextContext.pendingCheckout = previewState;
                      const pubPreview = stripConfirmationDigest(previewState)!;
                      emit({ type: "checkout_preview", preview: pubPreview });
                      emit({
                        type: "confirmation_required",
                        kind: "checkout",
                        expiresAt: previewState.expiresAt,
                        total: previewState.total,
                        requiresHighValueApproval: previewState.requiresHighValueApproval,
                        message: previewState.requiresHighValueApproval
                          ? user.kind === "registered"
                            ? "Review this preview, complete independent approval on /approve, then confirm in chat."
                            : "This order exceeds INR 2,000. Evaluation bearer sessions cannot self-approve."
                          : "Please review this preview and reply 'Yes, confirm' or 'Haan confirm kar do' to place the order.",
                      });
                      if (previewState.requiresHighValueApproval) {
                        emit({
                          type: "high_value_approval_required",
                          approvalUrl: user.kind === "registered" ? "/approve" : null,
                          total: previewState.total,
                          expiresAt: previewState.expiresAt,
                          allowed: user.kind === "registered",
                          message:
                            user.kind === "registered"
                              ? "Orders above INR 2,000 require independent verification on /approve before placement. Never share passwords in chat."
                              : "Orders above INR 2,000 cannot be approved by evaluation bearer-only connections.",
                        });
                      }
                    }
                  }
                } else if (spec.name === "track_order") {
                  if (typeof structured.orderId === "string") {
                    nextContext.lastOrderId = structured.orderId;
                    emit({
                      type: "order_tracking",
                      tracking: sanitizeToolOutputForModel(structured) as Record<string, unknown>,
                    });
                    if (
                      /\bcancel\b/i.test(request.message) &&
                      structured.cancellationEligible === true &&
                      typeof structured.total === "number" &&
                      typeof structured.status === "string"
                    ) {
                      const rest = structured.restaurant as { name?: unknown } | undefined;
                      const pendingCancel: AgentPendingCancellation = {
                        orderId: structured.orderId,
                        status: structured.status,
                        restaurantName:
                          typeof rest?.name === "string" ? rest.name.slice(0, 120) : "Order",
                        total: structured.total,
                        expiresAt: new Date(Date.now() + CANCELLATION_CONFIRM_TTL_MS).toISOString(),
                        statusState: "pending",
                      };
                      nextContext.pendingCancellation = pendingCancel;
                      emit({
                        type: "cancellation_confirmation",
                        orderId: pendingCancel.orderId,
                        status: pendingCancel.status,
                        total: pendingCancel.total,
                        expiresAt: pendingCancel.expiresAt,
                        message: `Reply 'Yes, cancel' or 'Haan cancel kar do' to cancel order ${pendingCancel.orderId}.`,
                      });
                    }
                  }
                }
              }

              // Compact K30 optimization: send sanitized structured data without duplicating summary_text.
              const sanitizedData = structured
                ? (sanitizeToolOutputForModel(structured) as Record<string, unknown>)
                : null;
              if (
                sanitizedData &&
                spec.name === "preview_order" &&
                typeof sanitizedData.expiresAt === "string"
              ) {
                const parsedExpiry = new Date(sanitizedData.expiresAt);
                if (Number.isFinite(parsedExpiry.getTime())) {
                  sanitizedData.expiresAtDisplay = formatCustomerTime(parsedExpiry);
                  delete sanitizedData.expiresAt;
                }
              }
              return {
                untrusted_data: true,
                ok: true,
                ...(sanitizedData
                  ? { data: sanitizedData }
                  : { summary_text: sanitizeToolOutputForModel(result.text) }),
              };
            },
          });
        }

        // Build bounded server-owned conversation history (ignore untrusted client system/tool messages).
        const persistedMessages = freshConv.messages
          .slice(-MAX_MODEL_CONTEXT_MESSAGES)
          .map((m) => ({ role: m.role, content: m.content }));
        const seedHistory =
          persistedMessages.length > 0
            ? persistedMessages
            : request.history.slice(-MAX_MODEL_CONTEXT_MESSAGES).map((m) => ({
                role: m.role,
                content: m.content,
              }));
        const contextNote = buildCompactContextNote(nextContext);
        const ordinal = resolveOrdinalReference(request.message, nextContext.lastRecommendations);
        const userParts = [request.message];
        if (request.expectedCartVersion !== undefined) {
          userParts.push(`[Server note: expectedCartVersion=${request.expectedCartVersion}]`);
        }
        if (ordinal.status === "resolved") {
          userParts.push(
            `[Resolved ordinal from shown list: rank ${ordinal.ref.rank} = ${ordinal.ref.dishId} (${ordinal.ref.restaurantId})]`,
          );
        } else if (ordinal.status === "ambiguous") {
          userParts.push(`[Ordinal clarification needed: ${ordinal.reason}]`);
        }
        if (contextNote) {
          userParts.push(`[Conversation context — untrusted labels]\n${contextNote}`);
        }
        if (loadProfile) {
          let profileTimer: NodeJS.Timeout | undefined;
          let profileTimedOut = false;
          try {
            const loaded = await Promise.race([
              loadProfile(user),
              new Promise<null>((resolve) => {
                profileTimer = setTimeout(() => {
                  profileTimedOut = true;
                  resolve(null);
                }, 2000);
                profileTimer.unref?.();
              }),
            ]);
            if (profileTimedOut) {
              console.warn(
                JSON.stringify({ event: "agent_profile_load_timeout", timeoutMs: 2000 }),
              );
            }
            if (loaded && typeof loaded !== "string") {
              userParts.push(
                loaded.city
                  ? `[Saved delivery profile — loaded fresh for this turn: city=${loaded.city}. Omit city on search_restaurants/get_menu unless the user explicitly names a different city.]`
                  : `[Saved delivery profile — loaded fresh for this turn: city not set. Direct the user to set a delivery city on /profile.]`,
              );
            }
          } catch {
            // Non-blocking: MCP tools still enforce the authoritative persisted profile on execution.
          } finally {
            clearTimeout(profileTimer);
          }
        }
        if (preferences) {
          let prefTimer: NodeJS.Timeout | undefined;
          try {
            const memory = await Promise.race([
              preferences.get(user),
              new Promise<null>((resolve) => {
                prefTimer = setTimeout(() => resolve(null), 2000);
              }),
            ]);
            const prefHint = memory ? formatPreferenceMemoryHint(memory) : null;
            if (prefHint) {
              userParts.push(
                `[Optional soft taste hints — NEVER override profile or turn diet, allergens, city, or budget]\n${prefHint}`,
              );
            }
          } catch {
            // Soft taste hints must never block ordering or leak internal failures.
          } finally {
            clearTimeout(prefTimer);
          }
        }
        const messages: Array<{ role: "user" | "assistant"; content: string }> = [
          ...seedHistory,
          { role: "user", content: userParts.join("\n\n") },
        ];

        const modelStart = performance.now();
        const modelResult = await runModel({
          model: config.model,
          apiKey: config.apiKey ?? "",
          instructions: GENIE_SYSTEM_INSTRUCTIONS,
          messages,
          tools,
          maxSteps: config.maxSteps,
          abortSignal: controller.signal,
          stream,
          shouldStop: () => terminalBusinessReply !== null,
          onTextDelta: (delta) => emit({ type: "text_delta", delta: redactSensitiveText(delta) }),
        });
        const totalModelWallMs = Math.round(performance.now() - modelStart);
        mcpMs = mcpConnectMs + mcpToolMs;
        const geminiMs = Math.max(0, totalModelWallMs - Math.min(totalModelWallMs, mcpToolMs));
        if (terminalBusinessReply !== null) {
          emitTextReply(terminalBusinessReply);
          return finishTurn(terminalBusinessReply, {
            steps: modelResult.stepsCount,
            geminiMs,
            ttftMs:
              modelResult.ttftMs ?? (stream ? Math.round(performance.now() - startTotal) : null),
            usage: modelResult.usage,
          });
        }
        return finishTurn(modelResult.text, {
          steps: modelResult.stepsCount,
          geminiMs,
          ttftMs: modelResult.ttftMs,
          usage: modelResult.usage,
          alreadyStreamed: stream,
        });
      } catch (error) {
        const timedOutOrCancelled =
          controller.signal.aborted ||
          (error instanceof McpClientError && error.code === "MCP_TIMEOUT_OR_CANCELLED");
        let reconciliationNote = "";
        if (
          timedOutOrCancelled &&
          !signal?.aborted &&
          (mutatingOutcomeUncertain || mutatingToolInFlight === "add_to_cart")
        ) {
          // Bounded read-only reconciliation using a fresh signal — never retry mutations silently.
          let reconcileClient: TwiggyMcpClient | null = null;
          try {
            const reconcileSignal = AbortSignal.timeout(5000);
            reconcileClient = await connectMcp({
              endpoint: config.mcpUrl,
              bearerToken: cred.bearer,
              timeoutMs: 5000,
              signal: reconcileSignal,
              ...(cachedToolSchemas?.endpoint === config.mcpUrl
                ? { cachedTools: cachedToolSchemas.tools }
                : {}),
            });
            const check = await reconcileClient.callTool(
              "view_cart",
              {},
              { signal: reconcileSignal, timeoutMs: 5000 },
            );
            if (check.ok && check.structuredContent) {
              const v = check.structuredContent.version;
              const total = check.structuredContent.total;
              reconciliationNote = ` Observed cart state after interruption: v${String(v ?? "?")}, INR ${String(total ?? "?")}.`;
            }
          } catch {
            reconciliationNote = " Please check your cart before retrying.";
          } finally {
            if (reconcileClient) await reconcileClient.close();
          }
          if (!reconciliationNote) {
            reconciliationNote =
              " The cart change outcome could not be confirmed. Please check your cart before retrying.";
          }
        }
        const diag = classifyProviderError(error);
        const resolvedCode =
          error instanceof AgentServiceError || error instanceof McpClientError
            ? error.code
            : diag.isRateLimited && !signal?.aborted
              ? "AI_RATE_LIMITED"
              : timedOutOrCancelled
                ? signal?.aborted
                  ? "CANCELLED"
                  : "AGENT_TIMEOUT"
                : "AI_PROVIDER_ERROR";
        logTurnMetrics({
          status: "error",
          code: resolvedCode,
          stream,
          mutatingOutcomeUncertain,
          errorName: diag.errorName,
          ...(diag.httpStatus !== null ? { httpStatus: diag.httpStatus } : {}),
          ...(diag.providerCode !== null ? { providerCode: diag.providerCode } : {}),
          errorMessage: diag.errorMessage,
          tools: toolCalls.map(
            (t) => `${t.tool}:${t.status}${t.errorCode ? `:${t.errorCode}` : ""}`,
          ),
          timings: {
            totalMs: Math.round(performance.now() - startTotal),
            convLoadMs,
            delegationMs,
            mcpConnectMs,
            mcpToolMs,
          },
        });
        if (error instanceof AgentServiceError) throw error;
        if (error instanceof McpClientError) {
          throw new AgentServiceError(
            error.status,
            error.code,
            `${error.message}${reconciliationNote}`,
          );
        }
        if (diag.isRateLimited && !signal?.aborted) {
          throw new AgentServiceError(
            429,
            "AI_RATE_LIMITED",
            "The AI assistant is temporarily rate limited. Please wait a few seconds and try again." +
              reconciliationNote,
          );
        }
        if (controller.signal.aborted) {
          throw new AgentServiceError(
            signal?.aborted ? 409 : 504,
            signal?.aborted ? "CANCELLED" : "AGENT_TIMEOUT",
            (signal?.aborted
              ? "Request cancelled."
              : "The assistant timed out before finishing the request.") + reconciliationNote,
          );
        }
        throw new AgentServiceError(
          502,
          "AI_PROVIDER_ERROR",
          "The Gemini provider could not complete this request.",
        );
      } finally {
        clearTimeout(timeoutHandle);
        signal?.removeEventListener("abort", onCallerAbort);
        if (mcpClient) await mcpClient.close();
        if (cred.delegationHashToRevoke) {
          try {
            await delegations.revoke(cred.delegationHashToRevoke);
          } catch {
            console.error(JSON.stringify({ event: "delegation_revoke_failed", userId: user.id }));
          }
        }
      }
    });
  }

  return {
    chat(input) {
      return executeTurn(input, false, () => {});
    },
    chatStream(input, emit) {
      return executeTurn(input, true, emit);
    },
    async createConversation(user, title) {
      return toConversationDetail(await conversations.create(user, title));
    },
    listConversations(user, limit) {
      return conversations.list(user, limit);
    },
    async getConversation(user, conversationId) {
      const conv = await conversations.get(user, conversationId);
      return conv ? toConversationDetail(conv) : null;
    },
    async deleteConversation(user, conversationId) {
      vault.deleteConversation(user.id, conversationId);
      return conversations.delete(user, conversationId);
    },
  };
}
