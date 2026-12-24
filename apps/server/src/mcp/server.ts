import { McpServer } from "@modelcontextprotocol/server";
import { CartError, SearchError } from "@twiggy/commerce";
import type { Identity } from "@twiggy/shared";
import type { Store } from "../auth/store.js";

export const plannedTools = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type RequestContext = Readonly<{
  user: Readonly<Identity>;
  requestId: string;
  signal: AbortSignal;
  loadProfile: () => ReturnType<Store["profile"]>;
}>;

// Registrars use the SDK's registerTool with strict object schemas for both directions.
export type RegisterTools = (server: McpServer, context: RequestContext) => void;
const registry: Partial<Record<(typeof plannedTools)[number], RegisterTools>> = {};

export function createMcpServer(
  version: string,
  context: RequestContext,
  register?: RegisterTools,
) {
  const server = new McpServer(
    { name: "twiggy-genie", version },
    {
      capabilities: { tools: { listChanged: false } },
      supportedProtocolVersions: ["2025-11-25", "2025-06-18", "2025-03-26"],
      logger: {},
      maxToolInputElements: 256,
    },
  );
  for (const name of plannedTools) registry[name]?.(server, context);
  register?.(server, context);
  return server;
}

// Call only with an allowlisted, schema-validated public projection and safe summary.
export function toolResult<T extends Record<string, unknown>>(structuredContent: T, text: string) {
  return { structuredContent, content: [{ type: "text" as const, text }] };
}
export function toolFailure(error: unknown) {
  const known = error instanceof CartError || error instanceof SearchError;
  const code = known && /^[A-Z][A-Z0-9_]{1,63}$/.test(error.code) ? error.code : "INTERNAL_ERROR";
  return { isError: true, content: [{ type: "text" as const, text: code }] };
}
