import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";
import { DEFAULT_GEMINI_MODEL } from "@twiggy/shared";

const rootEnvFile = new URL("../../../../.env", import.meta.url);

export function loadRootEnvFallback(target: NodeJS.ProcessEnv = process.env) {
  if (!existsSync(rootEnvFile)) return;
  const parsed = parseEnv(readFileSync(rootEnvFile, "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (target[key] === undefined && value !== undefined) {
      target[key] = value;
    }
  }
}

const modelSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9._-]{0,127}$/i, "Invalid Gemini model identifier");

const intSetting = (fallback: number, min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .optional()
    .transform((v) => (v === undefined ? fallback : Number(v)))
    .pipe(z.int().min(min).max(max));

const agentUrlSchema = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.pathname === "/mcp" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}, "MCP_INTERNAL_URL must be an HTTP(S) /mcp URL without query, hash, or credentials");

export type AgentConfig = Readonly<{
  apiKey: string | undefined;
  model: string;
  maxSteps: number;
  timeoutMs: number;
  mcpTimeoutMs: number;
  delegationTtlSeconds: number;
  mcpUrl: string;
}>;

export function readAgentConfig(env: NodeJS.ProcessEnv, port: number): AgentConfig {
  const model = modelSchema.parse(env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  const maxSteps = intSetting(6, 1, 12).parse(env.AGENT_MAX_STEPS?.trim() || undefined);
  const timeoutMs = intSetting(60000, 1000, 120000).parse(
    env.AGENT_TIMEOUT_MS?.trim() || undefined,
  );
  const mcpTimeoutMs = intSetting(45000, 1000, 60000).parse(
    env.MCP_CLIENT_TIMEOUT_MS?.trim() || undefined,
  );
  const delegationTtlSeconds = intSetting(300, 30, 600).parse(
    env.MCP_DELEGATION_TTL_SECONDS?.trim() || undefined,
  );
  const rawUrl = env.MCP_INTERNAL_URL?.trim();
  const mcpUrl = rawUrl ? agentUrlSchema.parse(rawUrl) : `http://127.0.0.1:${port}/mcp`;
  const rawKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  return Object.freeze({
    apiKey: rawKey || undefined,
    model,
    maxSteps,
    timeoutMs,
    mcpTimeoutMs,
    delegationTtlSeconds,
    mcpUrl,
  });
}
