import { McpServer } from "@modelcontextprotocol/server";
import { commerceTools } from "./tools.js";
export { toolFailure, toolResult } from "./results.js";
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
const registry = commerceTools();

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
  (register ?? registry)(server, context);
  return server;
}
