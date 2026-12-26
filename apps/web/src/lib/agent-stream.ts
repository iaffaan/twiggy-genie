// Pure SSE frame parser, cart normalizer, and deterministic chat stream state reducer.
// Shared between the Next.js chat workspace and Vitest unit tests (zero DOM/React coupling).
import {
  agentStreamEventSchema,
  type AgentPendingCancellation,
  type AgentPendingCheckout,
  type AgentPersistenceMode,
  type AgentRecommendationRef,
  type AgentStreamEvent,
  type AgentTimings,
  type AgentUsage,
} from "@twiggy/shared";

export type PublicPendingCheckout = Omit<AgentPendingCheckout, "confirmationDigest">;

export function formatRank(rank: number): string {
  return String(rank).padStart(2, "0");
}

export type CartSnapshotItem = {
  dishId: string;
  name: string | null;
  quantity: number;
  unitPrice: number | null;
  subtotal: number | null;
  vegType: "veg" | "egg" | "nonveg" | null;
  jainFriendly: boolean | null;
  spiceLevel: number | null;
  allergens: string[] | null;
  eligible: boolean;
  reasons: string[];
};

export type CartSnapshotWarning = {
  code: string;
  dishId?: string;
  message?: string;
};

export type CartSnapshot = {
  version: number;
  restaurant: { id: string; name: string | null; isOpen: boolean | null } | null;
  items: CartSnapshotItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number | null;
  defaultBudget: number | null;
  explicitBudget: number | null;
  excludedAllergens: string[];
  exceedsDefaultBudget: boolean;
  exceedsExplicitBudget: boolean;
  requiresHighValueApproval: boolean;
  checkoutEligible: boolean;
  warnings: CartSnapshotWarning[];
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function asNullableNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asBool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

// Safely normalizes BOTH full REST GET /api/cart payloads AND compact MCP cart_updated payloads
// (MCP cartOutput omits `id` and `warnings[].message`).
export function normalizeCartSnapshot(raw: unknown): CartSnapshot | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.version !== "number" || !Array.isArray(rec.items)) return null;

  const restRaw = asRecord(rec.restaurant);
  const restaurant =
    restRaw && typeof restRaw.id === "string"
      ? {
          id: restRaw.id,
          name: typeof restRaw.name === "string" ? restRaw.name : null,
          isOpen: typeof restRaw.isOpen === "boolean" ? restRaw.isOpen : null,
        }
      : null;

  const items: CartSnapshotItem[] = [];
  for (const entry of rec.items) {
    const it = asRecord(entry);
    if (!it || typeof it.dishId !== "string") continue;
    const veg = it.vegType;
    items.push({
      dishId: it.dishId,
      name: typeof it.name === "string" ? it.name : null,
      quantity: Math.max(1, Math.trunc(asNum(it.quantity, 1))),
      unitPrice: asNullableNum(it.unitPrice),
      subtotal: asNullableNum(it.subtotal),
      vegType: veg === "veg" || veg === "egg" || veg === "nonveg" ? veg : null,
      jainFriendly: typeof it.jainFriendly === "boolean" ? it.jainFriendly : null,
      spiceLevel: asNullableNum(it.spiceLevel),
      allergens: Array.isArray(it.allergens)
        ? it.allergens.filter((a): a is string => typeof a === "string")
        : null,
      eligible: asBool(it.eligible, true),
      reasons: Array.isArray(it.reasons)
        ? it.reasons.filter((r): r is string => typeof r === "string")
        : [],
    });
  }

  const warnings: CartSnapshotWarning[] = [];
  if (Array.isArray(rec.warnings)) {
    for (const entry of rec.warnings) {
      const w = asRecord(entry);
      if (!w || typeof w.code !== "string") continue;
      warnings.push({
        code: w.code,
        ...(typeof w.dishId === "string" ? { dishId: w.dishId } : {}),
        ...(typeof w.message === "string" ? { message: w.message } : {}),
      });
    }
  }

  return {
    version: Math.max(0, Math.trunc(rec.version)),
    restaurant,
    items,
    itemCount: Math.max(
      0,
      Math.trunc(
        asNum(
          rec.itemCount,
          items.reduce((s, i) => s + i.quantity, 0),
        ),
      ),
    ),
    subtotal: Math.max(0, Math.trunc(asNum(rec.subtotal, 0))),
    deliveryFee: Math.max(0, Math.trunc(asNum(rec.deliveryFee, 0))),
    total: Math.max(0, Math.trunc(asNum(rec.total, 0))),
    etaMinutes: asNullableNum(rec.etaMinutes),
    defaultBudget: asNullableNum(rec.defaultBudget),
    explicitBudget: asNullableNum(rec.explicitBudget),
    excludedAllergens: Array.isArray(rec.excludedAllergens)
      ? rec.excludedAllergens.filter((a): a is string => typeof a === "string")
      : [],
    exceedsDefaultBudget: asBool(rec.exceedsDefaultBudget, false),
    exceedsExplicitBudget: asBool(rec.exceedsExplicitBudget, false),
    requiresHighValueApproval: asBool(rec.requiresHighValueApproval, false),
    checkoutEligible: asBool(rec.checkoutEligible, false),
    warnings,
  };
}

export type ActiveToolState = {
  tool: string;
  label: string;
  status: "running" | "completed" | "failed";
  summary?: string;
  durationMs?: number;
  errorCode?: string;
  blocked?: boolean;
};

export type UiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  streaming?: boolean;
  interrupted?: boolean;
  recommendations?: AgentRecommendationRef[];
};

/**
 * Anchors a turn's recommendations directly on the owning assistant message so newer
 * turns (e.g. cart conflict, follow-ups) always render BELOW the old recommendation cards.
 */
export function setMessageRecommendations(
  messages: readonly UiMessage[],
  messageId: string,
  recommendations: readonly AgentRecommendationRef[],
): UiMessage[] {
  return messages.map((m) =>
    m.id === messageId ? { ...m, recommendations: [...recommendations] } : m,
  );
}

/**
 * Re-attaches restored conversation recommendations strictly beneath the most recent
 * assistant message that cites matching dish IDs (falling back to the last assistant
 * message only when no dish ID appears in history).
 */
export function attachRecommendationsToMessages(
  messages: readonly UiMessage[],
  recommendations: readonly AgentRecommendationRef[],
): UiMessage[] {
  if (recommendations.length === 0 || messages.length === 0) return [...messages];
  const dishIds = new Set(recommendations.map((r) => r.dishId.toUpperCase()));
  let ownerIndex = -1;
  let lastAssistantIndex = -1;

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i]!;
    if (msg.role !== "assistant") continue;
    if (lastAssistantIndex === -1) lastAssistantIndex = i;
    const citesRecommendation = Array.from(msg.content.matchAll(/\bD\d{4}\b/gi)).some((m) =>
      dishIds.has(m[0].toUpperCase()),
    );
    if (citesRecommendation) {
      ownerIndex = i;
      break;
    }
  }
  const targetIndex = ownerIndex !== -1 ? ownerIndex : lastAssistantIndex;
  if (targetIndex === -1) return [...messages];
  return messages.map((m, idx) =>
    idx === targetIndex ? { ...m, recommendations: [...recommendations] } : m,
  );
}

export type StreamTurnState = {
  conversationId: string | null;
  persistence: AgentPersistenceMode | null;
  streaming: boolean;
  streamText: string;
  activeTool: ActiveToolState | null;
  toolHistory: ActiveToolState[];
  recommendations: AgentRecommendationRef[] | null;
  cart: CartSnapshot | null;
  pendingCheckout: PublicPendingCheckout | null;
  pendingCancellation: AgentPendingCancellation | null;
  highValueApproval: {
    approvalUrl: string | null;
    total: number;
    expiresAt: string;
    allowed: boolean;
    message: string;
  } | null;
  orderPlaced: {
    orderId: string;
    total: number;
    etaMinutes: number;
    placedAt: string;
  } | null;
  orderCancelled: {
    orderId: string;
    previousStatus: "PLACED" | "ACCEPTED";
    cancelledAt: string;
  } | null;
  usage: AgentUsage | null;
  timings: AgentTimings | null;
  error: { code: string; message: string } | null;
  completedReply: string | null;
};

export function createInitialStreamTurnState(): StreamTurnState {
  return {
    conversationId: null,
    persistence: null,
    streaming: true,
    streamText: "",
    activeTool: null,
    toolHistory: [],
    recommendations: null,
    cart: null,
    pendingCheckout: null,
    pendingCancellation: null,
    highValueApproval: null,
    orderPlaced: null,
    orderCancelled: null,
    usage: null,
    timings: null,
    error: null,
    completedReply: null,
  };
}

// Parse incremental SSE frames from a rolling buffer, retaining any incomplete trailing frame.
export function consumeSseBuffer(
  buffer: string,
  chunk: string,
): { events: AgentStreamEvent[]; rest: string; invalidFrames: number } {
  const combined = (buffer + chunk).replace(/\r\n/g, "\n");
  const parts = combined.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: AgentStreamEvent[] = [];
  let invalidFrames = 0;

  for (const frame of parts) {
    const dataLines = frame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0) continue;
    const raw = dataLines.join("\n").trim();
    if (!raw || raw === "[DONE]") continue;
    try {
      const json: unknown = JSON.parse(raw);
      const parsed = agentStreamEventSchema.safeParse(json);
      if (parsed.success) {
        events.push(parsed.data);
      } else {
        invalidFrames += 1;
      }
    } catch {
      invalidFrames += 1;
    }
  }

  return { events, rest, invalidFrames };
}

export function reduceAgentStreamEvent(
  state: StreamTurnState,
  event: AgentStreamEvent,
): StreamTurnState {
  switch (event.type) {
    case "conversation":
      return {
        ...state,
        conversationId: event.conversationId,
        persistence: event.persistence,
      };
    case "tool_started": {
      const tool: ActiveToolState = {
        tool: event.tool,
        label: event.label,
        status: "running",
      };
      return {
        ...state,
        activeTool: tool,
      };
    }
    case "tool_completed": {
      const tool: ActiveToolState = {
        tool: event.tool,
        label: event.summary,
        status: "completed",
        summary: event.summary,
        durationMs: event.durationMs,
      };
      return {
        ...state,
        activeTool: tool,
        toolHistory: [...state.toolHistory, tool],
      };
    }
    case "tool_failed": {
      const tool: ActiveToolState = {
        tool: event.tool,
        label: event.summary,
        status: "failed",
        summary: event.summary,
        durationMs: event.durationMs,
        errorCode: event.errorCode,
        blocked: event.blocked,
      };
      return {
        ...state,
        activeTool: tool,
        toolHistory: [...state.toolHistory, tool],
      };
    }
    case "text_delta":
      return {
        ...state,
        streamText: state.streamText + event.delta,
      };
    case "recommendations":
      return {
        ...state,
        recommendations: event.items,
      };
    case "cart_updated": {
      const normalized = normalizeCartSnapshot(event.cart);
      return normalized ? { ...state, cart: normalized } : state;
    }
    case "checkout_preview":
      return {
        ...state,
        pendingCheckout: event.preview,
      };
    case "high_value_approval_required":
      return {
        ...state,
        highValueApproval: {
          approvalUrl: event.approvalUrl,
          total: event.total,
          expiresAt: event.expiresAt,
          allowed: event.allowed,
          message: event.message,
        },
      };
    case "order_placed":
      return {
        ...state,
        pendingCheckout: null,
        highValueApproval: null,
        orderPlaced: {
          orderId: event.orderId,
          total: event.total,
          etaMinutes: event.etaMinutes,
          placedAt: event.placedAt,
        },
      };
    case "cancellation_confirmation":
      return {
        ...state,
        pendingCancellation: {
          orderId: event.orderId,
          status: event.status,
          restaurantName: "Order",
          total: event.total,
          expiresAt: event.expiresAt,
          statusState: "pending",
        },
      };
    case "order_cancelled":
      return {
        ...state,
        pendingCancellation: null,
        orderCancelled: {
          orderId: event.orderId,
          previousStatus: event.previousStatus,
          cancelledAt: event.cancelledAt,
        },
      };
    case "metadata":
      return {
        ...state,
        usage: event.usage,
        timings: event.timings,
      };
    case "error":
      return {
        ...state,
        streaming: false,
        activeTool: null,
        error: { code: event.code, message: event.message },
      };
    case "done":
      return {
        ...state,
        conversationId: event.conversationId,
        streaming: false,
        completedReply: event.reply,
        streamText: event.reply || state.streamText,
      };
    default:
      // Future Phase 8B confirmation/approval/tracking/cancellation events are accepted cleanly.
      return state;
  }
}
