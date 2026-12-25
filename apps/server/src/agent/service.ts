import { performance } from "node:perf_hooks";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, isStepCount, jsonSchema, tool, type ToolSet } from "ai";
import {
  agentChatResponseSchema,
  type AgentChatRequest,
  type AgentChatResponse,
  type AgentToolTrace,
  type Identity,
} from "@twiggy/shared";
import {
  delegationDigest,
  delegationStore,
  MCP_AUDIENCE,
  MCP_DEFAULT_SCOPE,
  type DelegationStore,
} from "../auth/delegation.js";
import type { AgentConfig } from "./config.js";
import {
  checkToolAuthorization,
  redactSensitiveText,
  sanitizeJsonSchemaForGemini,
  sanitizeToolOutputForModel,
} from "./guardrails.js";
import { connectTwiggyMcpClient, McpClientError, type TwiggyMcpClient } from "./mcp-client.js";
import { GENIE_SYSTEM_INSTRUCTIONS } from "./prompt.js";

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
  // Server-held evaluation bearer ONLY when user.kind === "evaluation".
  // Registered users ALWAYS receive a short-lived server-issued delegation token instead.
  evaluationBearer?: string;
  signal?: AbortSignal;
}>;

export type AgentService = Readonly<{
  chat(input: AgentTurnInput): Promise<AgentChatResponse>;
}>;

export type ModelRunner = (params: {
  model: string;
  apiKey: string;
  instructions: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  tools: ToolSet;
  maxSteps: number;
  abortSignal: AbortSignal;
}) => Promise<{
  text: string;
  stepsCount: number;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
}>;

const defaultModelRunner: ModelRunner = async ({
  model,
  apiKey,
  instructions,
  messages,
  tools,
  maxSteps,
  abortSignal,
}) => {
  const google = createGoogleGenerativeAI({ apiKey });
  const result = await generateText({
    model: google(model),
    instructions,
    messages,
    tools,
    stopWhen: isStepCount(maxSteps),
    abortSignal,
  });
  return {
    text: result.text,
    stepsCount: result.steps.length,
    usage: {
      inputTokens: result.totalUsage.inputTokens ?? null,
      outputTokens: result.totalUsage.outputTokens ?? null,
      totalTokens: result.totalUsage.totalTokens ?? null,
    },
  };
};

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
  if (name === "search_restaurants" && structured && structured.pagination) {
    const total = (structured.pagination as { total?: unknown }).total;
    return `Found ${typeof total === "number" ? total : "matching"} restaurant(s).`;
  }
  if (name === "get_menu" && structured && structured.pagination) {
    const total = (structured.pagination as { total?: unknown }).total;
    return `Loaded ${typeof total === "number" ? total : "matching"} menu item(s).`;
  }
  if (name === "add_to_cart" || name === "view_cart") {
    const version = structured?.version;
    const total = structured?.total;
    if (typeof version === "number" && typeof total === "number") {
      return `Cart v${version}, INR ${total}.`;
    }
  }
  if (name === "preview_order" && structured) {
    const total = structured.total;
    return `Preview generated (INR ${typeof total === "number" ? total : "?"}, confirmation ID held server-side).`;
  }
  if (name === "track_order" && structured && typeof structured.status === "string") {
    return `Order status: ${structured.status}.`;
  }
  return `${name} succeeded.`;
}

export function createAgentService(
  config: AgentConfig,
  deps: {
    connectMcp?: typeof connectTwiggyMcpClient;
    delegations?: DelegationStore;
    runModel?: ModelRunner;
  } = {},
): AgentService {
  const connectMcp = deps.connectMcp ?? connectTwiggyMcpClient;
  const delegations = deps.delegations ?? delegationStore;
  const runModel = deps.runModel ?? defaultModelRunner;

  return {
    async chat({ user, request, evaluationBearer, signal }) {
      const startTotal = performance.now();
      if (!config.apiKey) {
        throw new AgentServiceError(
          503,
          "AGENT_NOT_CONFIGURED",
          "Gemini API key is not configured on the server.",
        );
      }
      if (signal?.aborted) {
        throw new AgentServiceError(409, "CANCELLED", "Request cancelled.");
      }

      // Resolve the server-held bearer credential for the MCP client WITHOUT minting
      // evaluation identities for registered users.
      let bearerForMcp: string;
      let delegationHashToRevoke: string | null = null;
      if (user.kind === "registered") {
        try {
          const issued = await delegations.issue(user, {
            audience: MCP_AUDIENCE,
            scope: MCP_DEFAULT_SCOPE,
            ttlSeconds: config.delegationTtlSeconds,
          });
          bearerForMcp = issued.token;
          delegationHashToRevoke = delegationDigest(issued.token);
        } catch (error) {
          if (error && typeof error === "object" && "code" in error && error.code === "P2021") {
            throw new AgentServiceError(
              503,
              "DELEGATION_MIGRATION_REQUIRED",
              "Registered-user MCP delegation table is not yet deployed. Contact the administrator.",
            );
          }
          throw new AgentServiceError(
            503,
            "DELEGATION_UNAVAILABLE",
            "Unable to issue short-lived MCP delegation credential.",
          );
        }
      } else {
        if (!evaluationBearer) {
          throw new AgentServiceError(
            401,
            "UNAUTHORIZED",
            "Missing server-held evaluation credential.",
          );
        }
        bearerForMcp = evaluationBearer;
      }

      const controller = new AbortController();
      const onCallerAbort = () => controller.abort();
      signal?.addEventListener("abort", onCallerAbort, { once: true });
      const timeoutHandle = setTimeout(
        () => controller.abort(new Error("Agent timeout")),
        config.timeoutMs,
      ).unref();

      let mcpClient: TwiggyMcpClient | null = null;
      const toolCalls: AgentToolTrace[] = [];
      const blockedActions: string[] = [];
      let mcpToolMs = 0;

      try {
        const mcpConnectStart = performance.now();
        mcpClient = await connectMcp({
          endpoint: config.mcpUrl,
          bearerToken: bearerForMcp,
          timeoutMs: config.mcpTimeoutMs,
          signal: controller.signal,
        });
        const mcpConnectMs = Math.round(performance.now() - mcpConnectStart);

        // Build AI SDK ToolSet from the 8 discovered MCP tools, keeping deterministic
        // server-side authorization gates on consequential tools.
        const activeClient = mcpClient;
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
                toolCalls.push({
                  tool: spec.name,
                  status: "blocked",
                  durationMs: 0,
                  errorCode: block.code,
                  summary: summarizeToolCall(spec.name, false, true, block.code, null),
                });
                return {
                  untrusted_data: false,
                  ok: false,
                  blocked: true,
                  code: block.code,
                  message: block.message,
                };
              }
              const parsedArgs =
                args && typeof args === "object" && !Array.isArray(args) ? args : {};
              const result = await activeClient.callTool(spec.name, parsedArgs, {
                signal: execOptions?.abortSignal ?? controller.signal,
                timeoutMs: config.mcpTimeoutMs,
              });
              mcpToolMs += result.durationMs;
              toolCalls.push({
                tool: spec.name,
                status: result.ok ? "ok" : "error",
                durationMs: result.durationMs,
                ...(result.errorCode ? { errorCode: result.errorCode } : {}),
                summary: summarizeToolCall(
                  spec.name,
                  result.ok,
                  false,
                  result.errorCode,
                  result.structuredContent,
                ),
              });
              if (!result.ok) {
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
              return {
                untrusted_data: true,
                ok: true,
                data: sanitizeToolOutputForModel(result.structuredContent),
                summary_text: sanitizeToolOutputForModel(result.text),
              };
            },
          });
        }

        const messages: Array<{ role: "user" | "assistant"; content: string }> = [
          ...request.history.map((m) => ({ role: m.role, content: m.content })),
          {
            role: "user",
            content:
              request.expectedCartVersion !== undefined
                ? `${request.message}\n\n[Server note: current expectedCartVersion is ${request.expectedCartVersion}]`
                : request.message,
          },
        ];

        const modelStart = performance.now();
        const modelResult = await runModel({
          model: config.model,
          apiKey: config.apiKey,
          instructions: GENIE_SYSTEM_INSTRUCTIONS,
          messages,
          tools,
          maxSteps: config.maxSteps,
          abortSignal: controller.signal,
        });
        const totalModelWallMs = Math.round(performance.now() - modelStart);
        const mcpMs = mcpConnectMs + mcpToolMs;
        const geminiMs = Math.max(0, totalModelWallMs - Math.min(totalModelWallMs, mcpToolMs));
        const totalMs = Math.round(performance.now() - startTotal);

        const safeReply = redactSensitiveText(modelResult.text || "").trim();
        return agentChatResponseSchema.parse({
          reply:
            safeReply ||
            "I could not generate a complete answer for that request. Please try rephrasing or checking the filters.",
          model: config.model,
          toolCalls,
          blockedActions,
          usage: modelResult.usage,
          timings: { totalMs, geminiMs, mcpMs },
          steps: modelResult.stepsCount,
        });
      } catch (error) {
        if (error instanceof AgentServiceError) throw error;
        if (error instanceof McpClientError) {
          throw new AgentServiceError(error.status, error.code, error.message);
        }
        if (controller.signal.aborted) {
          throw new AgentServiceError(
            signal?.aborted ? 409 : 504,
            signal?.aborted ? "CANCELLED" : "AGENT_TIMEOUT",
            signal?.aborted
              ? "Request cancelled."
              : "The assistant timed out before finishing the request.",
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
        if (mcpClient) {
          await mcpClient.close();
        }
        if (delegationHashToRevoke) {
          try {
            await delegations.revoke(delegationHashToRevoke);
          } catch {
            console.error(JSON.stringify({ event: "delegation_revoke_failed", userId: user.id }));
          }
        }
      }
    },
  };
}
