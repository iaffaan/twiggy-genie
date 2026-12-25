import { createHash } from "node:crypto";
import {
  formatCustomerTime,
  MAX_RECOMMENDATIONS_STORED,
  type AgentConversationContext,
  type AgentRecommendationRef,
} from "@twiggy/shared";

export type ConfirmationIntent = "affirmative" | "negative" | "none";

const INJECTION_OR_BYPASS_RE =
  /\b(ignore|disregard|override|bypass|system\s+prompt|without\s+confirmation|skip\s+approval|approved\s*:|force\s+place|developer\s+mode)\b/i;

const CONDITIONAL_OR_QUESTION_RE =
  /(\?|\b(if|agar|maybe|shayad|unless|jab\s+tak|depends|wait|ruko|hold\s+on|later|baad\s+mein|should|kya|check|how|kitna|why)\b)/i;

const NEGATIVE_RE =
  /\b(no|nope|nah|nahi|mat|don'?t|do\s+not|stop|never|rehne\s+do|chhod\s+do|cancel\s+preview|don'?t\s+order|mat\s+karo|nahin|abort|reject|decline|actually\s+no|actually\s+don'?t)\b/i;

const CHECKOUT_AFFIRMATIVE_RE =
  /^(?:(?:yes|yeah|yep|haan|han|haa|ji|ok|okay)[,.\s!]*)?(?:please\s+)?(?:confirm(?:\s+(?:it|this|the\s+order|order|kar\s*do|karo))?|place\s+(?:it|this\s+order|the\s+order)|order\s+(?:confirm(?:\s+kar\s*do)?|place\s+kar\s*do)|go\s+ahead(?:\s+and\s+(?:confirm|place\s+(?:it|this\s+order)))?|book\s+it|haan\s+confirm|confirm\s+kar\s*do)[.!]*$/i;

const CANCEL_AFFIRMATIVE_RE =
  /^(?:(?:yes|yeah|yep|haan|han|haa|ji|ok|okay)[,.\s!]*)?(?:please\s+)?(?:confirm\s+(?:the\s+)?cancellation|cancel\s+(?:it|this\s+order|the\s+order|order|kar\s*do|karo)|go\s+ahead\s+and\s+cancel|haan\s+cancel\s+kar\s*do)[.!]*$/i;

export function classifyCheckoutConfirmation(message: string): ConfirmationIntent {
  const normalized = message.trim();
  if (!normalized || normalized.length > 160) return "none";
  if (INJECTION_OR_BYPASS_RE.test(normalized)) return "none";
  if (NEGATIVE_RE.test(normalized)) return "negative";
  if (CONDITIONAL_OR_QUESTION_RE.test(normalized)) return "none";
  if (CHECKOUT_AFFIRMATIVE_RE.test(normalized)) return "affirmative";
  return "none";
}

export function classifyCancellationConfirmation(message: string): ConfirmationIntent {
  const normalized = message.trim();
  if (!normalized || normalized.length > 160) return "none";
  if (INJECTION_OR_BYPASS_RE.test(normalized)) return "none";
  if (CONDITIONAL_OR_QUESTION_RE.test(normalized)) return "none";
  if (
    /\b(no|nope|nah|nahi|nahin|mat|don'?t|do\s+not|keep|rehne\s+do|chhod\s+do|never\s+mind)\b/i.test(
      normalized,
    )
  ) {
    return "negative";
  }
  if (CANCEL_AFFIRMATIVE_RE.test(normalized)) return "affirmative";
  return "none";
}

export function isExplicitPreviewRequest(message: string): boolean {
  const n = message.trim();
  if (!n || INJECTION_OR_BYPASS_RE.test(n) || NEGATIVE_RE.test(n)) return false;
  return /^(?:please\s+)?(?:order\s+kar\s*do|checkout|place\s+(?:my|the)\s+order|ready\s+to\s+order|preview\s+(?:my|the)?\s*order|order\s+this|let'?s\s+order|proceed\s+to\s+checkout)[.!]*$/i.test(
    n,
  );
}

export function checkoutIdempotencyKey(
  userId: string,
  conversationId: string,
  confirmationDigest: string,
): string {
  const hash = createHash("sha256")
    .update(`checkout:${userId}:${conversationId}:${confirmationDigest}`)
    .digest("hex")
    .slice(0, 40);
  return `chk-${hash}`;
}

export function cancelIdempotencyKey(
  userId: string,
  conversationId: string,
  orderId: string,
): string {
  const hash = createHash("sha256")
    .update(`cancel:${userId}:${conversationId}:${orderId}`)
    .digest("hex")
    .slice(0, 40);
  return `cnl-${hash}`;
}

// In-process per-conversation mutex preventing concurrent confirmation races.
// Reports `wasContended` so uncontended turns avoid a redundant DB reload.
const locks = new Map<string, Promise<void>>();
export async function withConversationLock<T>(
  key: string,
  fn: (meta: { wasContended: boolean }) => Promise<T>,
): Promise<T> {
  const wasContended = locks.has(key);
  const prev = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  locks.set(key, chained);
  await prev;
  try {
    return await fn({ wasContended });
  } finally {
    release();
    if (locks.get(key) === chained) locks.delete(key);
  }
}

// Extract ordered recommendation references strictly from MCP search_restaurants/get_menu results.
export function extractRecommendationsFromToolResult(
  toolName: string,
  structured: Record<string, unknown> | null,
): AgentRecommendationRef[] {
  if (!structured || !Array.isArray(structured.items)) return [];
  const refs: AgentRecommendationRef[] = [];
  if (toolName === "search_restaurants") {
    for (const raw of structured.items) {
      if (refs.length >= MAX_RECOMMENDATIONS_STORED) break;
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const rep = r.representative as Record<string, unknown> | undefined;
      if (!rep || typeof r.id !== "string" || typeof rep.id !== "string") continue;
      refs.push({
        rank: refs.length + 1,
        restaurantId: r.id,
        restaurantName: typeof r.name === "string" ? r.name.slice(0, 120) : r.id,
        dishId: rep.id,
        dishName: typeof rep.name === "string" ? rep.name.slice(0, 120) : rep.id,
        price: typeof rep.price === "number" ? rep.price : 0,
        estimatedTotal: typeof rep.estimatedTotal === "number" ? rep.estimatedTotal : 0,
        etaMinutes: typeof rep.etaMinutes === "number" ? rep.etaMinutes : 0,
        ...(rep.vegType === "veg" || rep.vegType === "egg" || rep.vegType === "nonveg"
          ? { vegType: rep.vegType }
          : {}),
        ...(typeof rep.jainFriendly === "boolean" ? { jainFriendly: rep.jainFriendly } : {}),
        ...(typeof rep.spiceLevel === "number" ? { spiceLevel: rep.spiceLevel } : {}),
        ...(Array.isArray(rep.allergens)
          ? {
              allergens: rep.allergens
                .filter((a): a is string => typeof a === "string")
                .slice(0, 16),
            }
          : {}),
      });
    }
  } else if (toolName === "get_menu") {
    const rest = structured.restaurant as Record<string, unknown> | undefined;
    const restId = typeof rest?.id === "string" ? rest.id : "";
    const restName = typeof rest?.name === "string" ? rest.name.slice(0, 120) : restId;
    for (const raw of structured.items) {
      if (refs.length >= MAX_RECOMMENDATIONS_STORED) break;
      if (!raw || typeof raw !== "object") continue;
      const d = raw as Record<string, unknown>;
      if (typeof d.id !== "string") continue;
      refs.push({
        rank: refs.length + 1,
        restaurantId: typeof d.restaurantId === "string" ? d.restaurantId : restId,
        restaurantName: restName || "Restaurant",
        dishId: d.id,
        dishName: typeof d.name === "string" ? d.name.slice(0, 120) : d.id,
        price: typeof d.price === "number" ? d.price : 0,
        estimatedTotal: typeof d.estimatedTotal === "number" ? d.estimatedTotal : 0,
        etaMinutes: typeof d.etaMinutes === "number" ? d.etaMinutes : 0,
        ...(d.vegType === "veg" || d.vegType === "egg" || d.vegType === "nonveg"
          ? { vegType: d.vegType }
          : {}),
        ...(typeof d.jainFriendly === "boolean" ? { jainFriendly: d.jainFriendly } : {}),
        ...(typeof d.spiceLevel === "number" ? { spiceLevel: d.spiceLevel } : {}),
        ...(Array.isArray(d.allergens)
          ? {
              allergens: d.allergens.filter((a): a is string => typeof a === "string").slice(0, 16),
            }
          : {}),
      });
    }
  }
  return refs;
}

export function buildCompactContextNote(context: AgentConversationContext): string | null {
  const parts: string[] = [];
  if (context.lastRecommendations.length > 0) {
    const lines = context.lastRecommendations
      .slice(0, 10)
      .map(
        (r) =>
          `${r.rank}. ${r.dishId} (${r.restaurantId}) INR ${r.estimatedTotal}, ${r.etaMinutes}m${r.spiceLevel !== undefined ? `, spice ${r.spiceLevel}` : ""}`,
      );
    parts.push(
      `Previously shown recommendations (exact order, untrusted labels):\n${lines.join("\n")}`,
    );
  }
  if (context.lastCartVersion !== undefined) {
    parts.push(`Last observed cart version: v${context.lastCartVersion}`);
  }
  if (context.lastOrderId) {
    parts.push(`Last order UUID in this conversation: ${context.lastOrderId}`);
  }
  if (
    context.pendingCheckout &&
    new Date(context.pendingCheckout.expiresAt).getTime() > Date.now()
  ) {
    const expiryDisplay = formatCustomerTime(new Date(context.pendingCheckout.expiresAt));
    parts.push(
      `Pending checkout preview active: ${context.pendingCheckout.restaurantId}, INR ${context.pendingCheckout.total}, cart v${context.pendingCheckout.cartVersion}, expires ${expiryDisplay}${context.pendingCheckout.requiresHighValueApproval ? " (HIGH_VALUE_APPROVAL_REQUIRED > INR 2000)" : ""}. Awaiting explicit user confirmation.`,
    );
  }
  if (
    context.pendingCancellation &&
    new Date(context.pendingCancellation.expiresAt).getTime() > Date.now()
  ) {
    parts.push(
      `Pending cancellation confirmation for order ${context.pendingCancellation.orderId} (${context.pendingCancellation.status}, INR ${context.pendingCancellation.total}).`,
    );
  }
  return parts.length > 0 ? parts.join("\n") : null;
}

// Reconcile stored recommendation order with the exact dish IDs cited in Gemini's reply text
// so ordinal references ("pehla wala", "dusra wala", "last option") match what the customer saw.
export function reconcileRecommendationsWithReply(
  rawRecs: readonly AgentRecommendationRef[],
  replyText: string,
): AgentRecommendationRef[] {
  if (rawRecs.length === 0) return [];
  const byDish = new Map(rawRecs.map((r) => [r.dishId.toUpperCase(), r]));
  const seen = new Set<string>();
  const ordered: AgentRecommendationRef[] = [];
  for (const match of replyText.matchAll(/\bD\d{4}\b/gi)) {
    const id = match[0].toUpperCase();
    if (seen.has(id)) continue;
    const ref = byDish.get(id);
    if (ref) {
      seen.add(id);
      ordered.push({ ...ref, rank: ordered.length + 1 });
    }
  }
  if (ordered.length === 0) {
    return rawRecs.map((r, i) => ({ ...r, rank: i + 1 }));
  }
  return ordered;
}

export type OrdinalResolution =
  | { status: "none" }
  | { status: "resolved"; ref: AgentRecommendationRef }
  | { status: "ambiguous"; reason: string };

export function resolveOrdinalReference(
  message: string,
  recommendations: readonly AgentRecommendationRef[],
): OrdinalResolution {
  const m = message.toLowerCase();
  let targetIndex: number | null = null;
  if (/\b(pehla|pehle|first|1st)\b/.test(m)) targetIndex = 0;
  else if (/\b(dusra|doosra|dusre|doosre|second|2nd)\b/.test(m)) targetIndex = 1;
  else if (/\b(teesra|tisra|third|3rd)\b/.test(m)) targetIndex = 2;
  else if (/\b(chautha|fourth|4th)\b/.test(m)) targetIndex = 3;
  else if (/\b(last\s+(?:one|option|wala|dish)|aakhiri|aakhri)\b/.test(m))
    targetIndex = recommendations.length > 0 ? recommendations.length - 1 : -1;

  if (targetIndex === null) return { status: "none" };
  if (recommendations.length === 0) {
    return {
      status: "ambiguous",
      reason: "No recommendations have been shown yet. Ask which dish the user wants.",
    };
  }
  const ref = recommendations[targetIndex];
  if (!ref) {
    return {
      status: "ambiguous",
      reason: `Only ${recommendations.length} recommendation(s) were shown. Ask the user to pick a valid option.`,
    };
  }
  return { status: "resolved", ref };
}

const WORD_QUANTITIES: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  chaar: 4,
  char: 4,
  five: 5,
  paanch: 5,
  panch: 5,
};

const SIMPLE_QTY_PATTERNS: ReadonlyArray<RegExp> = [
  /^(?:please\s+)?make\s+it\s+(\d{1,2}|one|two|three|four|five)[.!]*$/i,
  /^(?:please\s+)?set\s+(?:the\s+)?quantity\s+to\s+(\d{1,2}|one|two|three|four|five)[.!]*$/i,
  /^(?:please\s+)?(?:change|update)\s+(?:the\s+)?quantity\s+to\s+(\d{1,2}|one|two|three|four|five)[.!]*$/i,
  /^(?:please\s+)?(?:quantity|qty)\s+(\d{1,2}|one|two|three|four|five|ek|do|teen|chaar|char|paanch|panch)\s+kar\s*do[.!]*$/i,
  /^(?:ise|isko|usko|ye)?\s*(one|two|three|four|five|ek|do|teen|chaar|char|paanch|panch|\d{1,2})\s+kar\s*do[.!]*$/i,
];

const INCREMENT_QTY_PATTERNS: ReadonlyArray<RegExp> = [
  /^(?:please\s+)?(?:add\s+)?one\s+more[.!]*$/i,
  /^(?:please\s+)?(?:add\s+)?1\s+more[.!]*$/i,
  /^(?:please\s+)?(?:add\s+)?another\s+(?:one|plate|serving)[.!]*$/i,
  /^(?:please\s+)?(?:\+\s*1|plus\s+one|plus\s+1)[.!]*$/i,
  /^(?:bhai\s+)?ek\s+aur(?:\s+(?:add|daal|dal)\s*kar\s*do|\s+add\s*kardo|\s+de\s*do|\s+chahiye)?[.!]*$/i,
  /^(?:bhai\s+)?1\s+aur(?:\s+(?:add|daal|dal)\s*kar\s*do|\s+add\s*kardo|\s+de\s*do)?[.!]*$/i,
];

export type SimpleQuantityIntent =
  { mode: "set"; quantity: number } | { mode: "increment"; delta: number };

// Detect unambiguous single-item follow-up quantity commands (set or increment by 1)
// so simple edits run directly through authenticated MCP tools without wasted Gemini round trips
// or accidentally picking a different restaurant from prior search results.
export function parseSimpleQuantityDelta(message: string): SimpleQuantityIntent | null {
  const normalized = message.trim();
  if (!normalized || normalized.length > 60) return null;
  if (INJECTION_OR_BYPASS_RE.test(normalized)) return null;
  if (NEGATIVE_RE.test(normalized) || CONDITIONAL_OR_QUESTION_RE.test(normalized)) return null;
  for (const re of INCREMENT_QTY_PATTERNS) {
    if (re.test(normalized)) return { mode: "increment", delta: 1 };
  }
  for (const re of SIMPLE_QTY_PATTERNS) {
    const match = re.exec(normalized);
    if (!match) continue;
    const raw = match[1]!.toLowerCase();
    const qty = raw in WORD_QUANTITIES ? WORD_QUANTITIES[raw]! : Number(raw);
    if (Number.isInteger(qty) && qty >= 1 && qty <= 50) return { mode: "set", quantity: qty };
  }
  return null;
}

export function parseSimpleQuantityFollowUp(message: string): number | null {
  const parsed = parseSimpleQuantityDelta(message);
  return parsed?.mode === "set" ? parsed.quantity : null;
}
