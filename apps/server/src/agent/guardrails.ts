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
