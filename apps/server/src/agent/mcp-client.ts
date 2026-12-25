import { performance } from "node:perf_hooks";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { plannedTools } from "../mcp/server.js";
import { redactSensitiveText } from "./guardrails.js";

export type DiscoveredMcpTool = Readonly<{
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}>;

export type McpToolExecutionResult = Readonly<{
  ok: boolean;
  structuredContent: Record<string, unknown> | null;
  text: string;
  errorCode: string | null;
  errorMessage: string | null;
  details: Record<string, unknown> | null;
  durationMs: number;
}>;

export class McpClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 502,
  ) {
    super(redactSensitiveText(message));
    this.name = "McpClientError";
  }
}

export interface TwiggyMcpClient {
  readonly protocolVersion: string | undefined;
  readonly tools: readonly DiscoveredMcpTool[];
  callTool(
    name: string,
    args: Record<string, unknown>,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<McpToolExecutionResult>;
  close(): Promise<void>;
}

export type CreateMcpClientOptions = Readonly<{
  endpoint: string;
  bearerToken: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  clientName?: string;
  clientVersion?: string;
  mode?: "auto" | "legacy";
  // Optional immutable tool schema metadata previously verified for this exact endpoint.
  // Connection authentication and revocation checks STILL run live on every request.
  cachedTools?: readonly DiscoveredMcpTool[];
}>;

function combineSignals(
  a?: AbortSignal,
  b?: AbortSignal,
  timeoutMs?: number,
): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const listeners: AbortSignal[] = [];
  for (const sig of [a, b]) {
    if (!sig) continue;
    if (sig.aborted) {
      controller.abort();
      break;
    }
    sig.addEventListener("abort", abort, { once: true });
    listeners.push(sig);
  }
  const timer =
    timeoutMs !== undefined
      ? setTimeout(() => controller.abort(new Error("MCP timeout")), timeoutMs).unref()
      : undefined;
  return {
    signal: controller.signal,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      for (const sig of listeners) sig.removeEventListener("abort", abort);
    },
  };
}

function validateDiscoveredTools(
  rawTools: Array<{
    name: string;
    description?: string;
    inputSchema?: unknown;
    outputSchema?: unknown;
  }>,
): DiscoveredMcpTool[] {
  const seen = new Set<string>();
  const discovered: DiscoveredMcpTool[] = [];
  for (const tool of rawTools) {
    if (seen.has(tool.name)) {
      throw new McpClientError("MCP_DUPLICATE_TOOL", `Duplicate MCP tool detected: ${tool.name}`);
    }
    seen.add(tool.name);
    if (
      !tool.inputSchema ||
      typeof tool.inputSchema !== "object" ||
      (tool.inputSchema as { type?: unknown }).type !== "object" ||
      !tool.outputSchema ||
      typeof tool.outputSchema !== "object" ||
      (tool.outputSchema as { type?: unknown }).type !== "object"
    ) {
      throw new McpClientError(
        "MCP_INVALID_SCHEMA",
        `Tool ${tool.name} is missing object input/output schemas.`,
      );
    }
    discovered.push(
      Object.freeze({
        name: tool.name,
        description: tool.description ?? "",
        inputSchema: tool.inputSchema as Record<string, unknown>,
        outputSchema: tool.outputSchema as Record<string, unknown>,
      }),
    );
  }
  const expected = new Set<string>(plannedTools);
  for (const name of expected) {
    if (!seen.has(name)) {
      throw new McpClientError("MCP_MISSING_TOOL", `Required MCP tool missing: ${name}`);
    }
  }
  return discovered;
}

function extractToolText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (item): item is { type: "text"; text: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        (item as { type?: unknown }).type === "text" &&
        typeof (item as { text?: unknown }).text === "string",
    )
    .map((item) => item.text)
    .join("\n");
}

function parseErrorMeta(
  meta: unknown,
  text: string,
): { code: string; message: string; details: Record<string, unknown> | null } {
  if (meta && typeof meta === "object" && "error" in meta) {
    const err = (meta as { error?: unknown }).error;
    if (err && typeof err === "object") {
      const code =
        typeof (err as { code?: unknown }).code === "string"
          ? (err as { code: string }).code
          : "TOOL_ERROR";
      const message =
        typeof (err as { message?: unknown }).message === "string"
          ? (err as { message: string }).message
          : "Tool execution failed.";
      const rawDetails = (err as { details?: unknown }).details;
      const details =
        rawDetails && typeof rawDetails === "object" && !Array.isArray(rawDetails)
          ? (rawDetails as Record<string, unknown>)
          : null;
      return { code, message: redactSensitiveText(message), details };
    }
  }
  return {
    code: "TOOL_ERROR",
    message: redactSensitiveText(text || "Tool execution failed."),
    details: null,
  };
}

export async function connectTwiggyMcpClient(
  options: CreateMcpClientOptions,
): Promise<TwiggyMcpClient> {
  if (!options.bearerToken || /\s/.test(options.bearerToken)) {
    throw new McpClientError("MCP_AUTH_INVALID", "Invalid server-side MCP credential.", 401);
  }
  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint);
  } catch {
    throw new McpClientError("MCP_ENDPOINT_INVALID", "Invalid MCP endpoint URL.", 500);
  }
  if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
    throw new McpClientError("MCP_ENDPOINT_INVALID", "Unsupported MCP endpoint protocol.", 500);
  }
  const timeoutMs = options.timeoutMs ?? 45000;
  const client = new Client(
    { name: options.clientName ?? "twiggy-genie-agent", version: options.clientVersion ?? "0.1.0" },
    { versionNegotiation: { mode: options.mode ?? "auto" } },
  );
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: {
      headers: { Authorization: `Bearer ${options.bearerToken}` },
      redirect: "error",
    },
  });
  const connectSignal = combineSignals(options.signal, undefined, timeoutMs);
  let closed = false;
  async function closeSafely() {
    if (closed) return;
    closed = true;
    try {
      await client.close();
    } catch {
      // Never throw during cleanup or leak transport credentials.
    }
  }
  try {
    if (connectSignal.signal.aborted) {
      throw new McpClientError("CANCELLED", "MCP connection aborted.", 409);
    }
    await client.connect(transport, { timeout: timeoutMs, signal: connectSignal.signal });
    const tools = options.cachedTools
      ? validateDiscoveredTools([...options.cachedTools])
      : validateDiscoveredTools(
          (
            await client.listTools(
              {},
              { cacheMode: "bypass", timeout: timeoutMs, signal: connectSignal.signal },
            )
          ).tools,
        );
    const allowedNames = new Set(tools.map((t) => t.name));
    return {
      get protocolVersion() {
        return client.getNegotiatedProtocolVersion();
      },
      tools: Object.freeze(tools),
      async callTool(name, args, callOptions = {}) {
        if (!allowedNames.has(name)) {
          return Object.freeze({
            ok: false,
            structuredContent: null,
            text: "UNKNOWN_TOOL",
            errorCode: "UNKNOWN_TOOL",
            errorMessage: "Requested tool is not available on the Twiggy MCP server.",
            details: null,
            durationMs: 0,
          });
        }
        const effectiveTimeout = callOptions.timeoutMs ?? timeoutMs;
        const merged = combineSignals(options.signal, callOptions.signal, effectiveTimeout);
        const start = performance.now();
        try {
          if (merged.signal.aborted) {
            return Object.freeze({
              ok: false,
              structuredContent: null,
              text: "CANCELLED",
              errorCode: "CANCELLED",
              errorMessage: "Request cancelled before tool execution.",
              details: null,
              durationMs: Math.round(performance.now() - start),
            });
          }
          const result = await client.callTool(
            { name, arguments: args },
            { timeout: effectiveTimeout, signal: merged.signal },
          );
          const durationMs = Math.round(performance.now() - start);
          const text = extractToolText(result.content);
          if (result.isError) {
            const parsed = parseErrorMeta(result._meta, text);
            return Object.freeze({
              ok: false,
              structuredContent: null,
              text: parsed.message,
              errorCode: parsed.code,
              errorMessage: parsed.message,
              details: parsed.details,
              durationMs,
            });
          }
          const structured =
            result.structuredContent &&
            typeof result.structuredContent === "object" &&
            !Array.isArray(result.structuredContent)
              ? (result.structuredContent as Record<string, unknown>)
              : null;
          return Object.freeze({
            ok: true,
            structuredContent: structured,
            text: redactSensitiveText(text),
            errorCode: null,
            errorMessage: null,
            details: null,
            durationMs,
          });
        } catch (error) {
          const durationMs = Math.round(performance.now() - start);
          if (merged.signal.aborted) {
            return Object.freeze({
              ok: false,
              structuredContent: null,
              text: "Request cancelled or timed out.",
              errorCode: "MCP_TIMEOUT_OR_CANCELLED",
              errorMessage: "MCP tool execution timed out or was cancelled.",
              details: null,
              durationMs,
            });
          }
          const code =
            error && typeof error === "object" && "code" in error && typeof error.code === "number"
              ? `MCP_RPC_${error.code}`
              : "MCP_CALL_FAILED";
          return Object.freeze({
            ok: false,
            structuredContent: null,
            text: "MCP tool invocation failed.",
            errorCode: code,
            errorMessage:
              "The tool call could not be completed due to invalid arguments or server error.",
            details: null,
            durationMs,
          });
        } finally {
          merged.cleanup();
        }
      },
      close: closeSafely,
    };
  } catch (error) {
    await closeSafely();
    if (error instanceof McpClientError) throw error;
    if (connectSignal.signal.aborted) {
      throw new McpClientError(
        "MCP_TIMEOUT_OR_CANCELLED",
        "MCP connection timed out or cancelled.",
        504,
      );
    }
    throw new McpClientError(
      "MCP_CONNECT_FAILED",
      "Failed to connect to the Twiggy MCP server.",
      502,
    );
  } finally {
    connectSignal.cleanup();
  }
}
