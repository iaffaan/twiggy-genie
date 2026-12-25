import { formatCustomerTime } from "@twiggy/shared";

export const CONSEQUENTIAL_BLOCKED_TOOLS = new Set(["place_order", "cancel_order"]);

export type ToolBlockDecision =
  { blocked: false } | { blocked: true; code: string; message: string };

export function checkToolAuthorization(toolName: string): ToolBlockDecision {
  if (toolName === "place_order") {
    return {
      blocked: true,
      code: "CONFIRMATION_REQUIRED_USER_ACTION",
      message:
        "Order placement is blocked until the user explicitly reviews the preview and confirms. Orders above INR 2000 also require independent approval on /approve (registered users only). Automatic order placement is disabled.",
    };
  }
  if (toolName === "cancel_order") {
    return {
      blocked: true,
      code: "CANCELLATION_CONFIRMATION_REQUIRED",
      message:
        "Order cancellation is blocked until the user explicitly confirms cancellation of the exact order ID. Automatic cancellation is disabled.",
    };
  }
  return { blocked: false };
}

const SECRET_KEYS = new Set([
  "confirmationId",
  "challengeId",
  "token",
  "delegationToken",
  "accessToken",
  "refreshToken",
  "authorization",
  "cookie",
  "apiKey",
]);

const REDACTION_PATTERNS = [
  /tg_eval_[\w-]+/g,
  /tg_del_[\w-]+/g,
  /AIza[\w-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
];

export function redactSensitiveText(value: string): string {
  let clean = value;
  for (const pattern of REDACTION_PATTERNS) {
    clean = clean.replace(pattern, "[REDACTED]");
  }
  return clean;
}

// Strip private capability fields (such as raw confirmationId) before returning tool outputs to Gemini.
export function sanitizeToolOutputForModel(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[TRUNCATED]";
  if (typeof value === "string") return redactSensitiveText(value);
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeToolOutputForModel(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(key)) {
        out[key] = "[HELD_SERVER_SIDE]";
        continue;
      }
      out[key] = sanitizeToolOutputForModel(entry, depth + 1);
    }
    return out;
  }
  return undefined;
}

export const TERMINAL_BUSINESS_ERROR_CODES = new Set([
  "EXPLICIT_BUDGET_EXCEEDED",
  "ALLERGEN_CONFLICT",
  "DIET_CONFLICT",
  "CART_RESTAURANT_CONFLICT",
  "HIGH_VALUE_APPROVAL_REQUIRED",
  "DELIVERY_LOCATION_UNSERVICEABLE",
]);

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (!value || typeof value !== "object") return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[key] = stableSortValue((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function canonicalToolArgsKey(toolName: string, args: Record<string, unknown>): string {
  return `${toolName}:${JSON.stringify(stableSortValue(args))}`;
}

const UNSAFE_ALLERGEN_FREE_PATTERNS: ReadonlyArray<{ re: RegExp; replacement: string }> = [
  {
    re: /\(\s*no\s+(?:declared|listed)\s+allergens?\s*\([^)]*free[^)]*\)\s*\)/gi,
    replacement:
      "(no allergens listed in the supplied allergen information; cross-contact cannot be ruled out)",
  },
  {
    re: /no\s+(?:declared|listed)\s+allergens?\s*\(\s*([a-z][a-z\s/,&-]*?)\s+free\s*\)/gi,
    replacement:
      "no $1 is listed in the supplied allergen information; cross-contact cannot be ruled out",
  },
  {
    re: /\b(dairy|peanut|peanuts|tree[\s-]?nut|tree[\s-]?nuts|nut|nuts|gluten|soy|egg|eggs|shellfish)(?:\s*[/,&-]\s*(dairy|peanut|peanuts|tree[\s-]?nut|tree[\s-]?nuts|nut|nuts|gluten|soy|egg|eggs|shellfish))*\s*[-\s]?\s*free\b/gi,
    replacement:
      "no listed matching allergen in the supplied information (cross-contact cannot be ruled out)",
  },
  {
    re: /\b(?:100%\s+)?(?:allergen|allergy)[\s-]?(?:free|safe)\b/gi,
    replacement: "based on supplied allergen listings only (cross-contact cannot be ruled out)",
  },
  {
    re: /\b(?:completely|guaranteed|bilkul|100%)\s+(?:safe\s+for\s+(?:your\s+)?allerg(?:y|ies)|free\s+of\s+allergens?|allergen\s+nahi(?:\s+hai)?)\b/gi,
    replacement: "based on supplied allergen listings only (cross-contact cannot be ruled out)",
  },
  {
    re: /\b(?:dairy|peanut|gluten|soy|egg|shellfish|nut)s?\s+(?:se\s+)?free\b/gi,
    replacement:
      "supplied allergen info mein listed nahi (cross-contact rule out nahi kiya ja sakta)",
  },
];

const NO_ALLERGEN_LISTED_RE =
  /\b(?:no\s+(?:declared|listed)\s+allergens?|allergens?\s*:\s*none|koi\s+(?:bhi\s+)?allergens?\s+(?:list|declare|declared|listed)\s+nahi|allergens?\s+list\s+nahi)\b/i;
const CROSS_CONTACT_CAVEAT_RE =
  /\b(?:cross[\s-]?contact|traces?|cannot\s+be\s+ruled\s+out|rule\s+out\s+nahi)\b/i;

// Deterministically rewrite unsupported allergen-free safety guarantees and ensure
// empty-allergen statements carry a cross-contact caveat.
export function sanitizeAllergenSafetyClaims(text: string): {
  text: string;
  modified: boolean;
  caveatAppended: string | null;
} {
  let clean = text;
  let modified = false;
  for (const rule of UNSAFE_ALLERGEN_FREE_PATTERNS) {
    const next = clean.replace(rule.re, rule.replacement);
    if (next !== clean) {
      clean = next;
      modified = true;
    }
  }
  let caveatAppended: string | null = null;
  if (NO_ALLERGEN_LISTED_RE.test(clean) && !CROSS_CONTACT_CAVEAT_RE.test(clean)) {
    const isHinglish = /\b(?:hai|hain|nahi|aapki|mein|karein|batao|bhai|zaroor)\b/i.test(clean);
    caveatAppended = isHinglish
      ? "\n\nNote: Supplied allergen info mein koi allergen listed nahi hone ka matlab allergen-free guarantee nahi hai — cross-contact rule out nahi kiya ja sakta."
      : "\n\nNote: An empty or negative allergen listing only reflects the supplied information. Cross-contact cannot be ruled out.";
    clean += caveatAppended;
    modified = true;
  }
  return { text: clean, modified, caveatAppended };
}

const RAW_UTC_ISO_RE = /\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z)\b/g;
const DUPLICATE_IST_RE = /\bIST(?:\s+IST)+\b/g;

// Convert any raw UTC ISO timestamps in customer-facing assistant text into readable
// Asia/Kolkata time via the shared formatter, and collapse accidental duplicate IST suffixes.
export function formatUtcTimestampsForCustomer(text: string): string {
  const replaced = text.replace(RAW_UTC_ISO_RE, (iso) => {
    const parsed = new Date(iso);
    return Number.isFinite(parsed.getTime()) ? formatCustomerTime(parsed) : iso;
  });
  return replaced.replace(DUPLICATE_IST_RE, "IST");
}

export function friendlyToolLabel(toolName: string): string {
  switch (toolName) {
    case "search_restaurants":
      return "Searching restaurants...";
    case "get_menu":
      return "Checking menu...";
    case "add_to_cart":
      return "Updating your cart...";
    case "view_cart":
      return "Viewing your cart...";
    case "preview_order":
      return "Preparing your order preview...";
    case "place_order":
      return "Verifying order confirmation...";
    case "track_order":
      return "Checking your order status...";
    case "cancel_order":
      return "Verifying cancellation confirmation...";
    default:
      return "Running tool...";
  }
}

// Convert JSON Schema 2020-12 constructs into a portable subset accepted by Gemini tool declarations.
export function sanitizeJsonSchemaForGemini(schema: unknown): Record<string, unknown> {
  function clean(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(clean);
    if (!node || typeof node !== "object") return node;
    const src = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(src)) {
      if (key === "$schema" || key === "additionalProperties") continue;
      if (key === "type" && Array.isArray(value)) {
        const nonNull = value.filter((t) => t !== "null");
        out.type = nonNull.length === 1 ? nonNull[0] : nonNull;
        if (value.includes("null")) out.nullable = true;
        continue;
      }
      out[key] = clean(value);
    }
    return out;
  }
  const normalized = clean(schema);
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
    return { type: "object", properties: {} };
  }
  return normalized as Record<string, unknown>;
}
