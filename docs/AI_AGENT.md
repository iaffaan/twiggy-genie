# Twiggy Genie AI Agent · Phase 7A (`P7A-001`)

Phase 7A introduces the server-side Gemini-powered AI agent foundation using the **official MCP TypeScript client SDK** (`@modelcontextprotocol/client@2.6.0`) over Twiggy's existing authenticated Streamable HTTP endpoint (`/mcp`). The agent **never** bypasses MCP to call commerce services, Prisma repositories, or equivalent REST commerce endpoints.

## Execution flow

```mermaid
sequenceDiagram
  participant C as Client / Future Web UI
  participant A as POST /api/agent/chat
  participant D as Delegation Store (DEC-090)
  participant G as Gemini via Vercel AI SDK
  participant MC as Server-side MCP Client
  participant MS as Streamable HTTP /mcp
  participant CS as @twiggy/commerce
  participant DB as Supabase PostgreSQL

  C->>A: Authenticated message (+ optional history)
  A->>A: Validate strict Zod input, CSRF/origin & rate limit
  alt Registered cookie user
    A->>D: Issue short-lived opaque tg_del_ (SHA-256 stored only)
  else Evaluation bearer user
    A->>A: Reuse request's server-held tg_eval_ bearer
  end
  A->>MC: Connect to /mcp with server-held bearer
  MC->>MS: Negotiate Streamable HTTP & tools/list
  MS-->>MC: Discover & validate exact 8 tools
  A->>G: generateText (instructions, history, 8 tools, isStepCount)
  loop Bounded multi-step tool loop (default max 6 steps)
    G-->>A: Tool call (e.g., search_restaurants / get_menu)
    alt Consequential tool (place_order / cancel_order)
      A-->>G: Deterministic block (never dispatched to MCP)
    else Allowed tool
      A->>MC: callTool (abort + timeout + latency measured)
      MC->>MS: POST /mcp with bearer
      MS->>CS: Authenticated owner-scoped service call
      CS->>DB: RLS-protected query / transaction
      DB-->>CS: Authoritative rows
      CS-->>MS: Typed result
      MS-->>MC: structuredContent / safe isError
      MC-->>A: Sanitized result (durationMs measured)
      A-->>G: { untrusted_data: true, data, summary_text }
    end
  end
  G-->>A: Grounded final reply + token usage
  A->>MC: Close client (finally)
  opt Registered delegation issued
    A->>D: Immediately revoke delegation token (finally)
  end
  A-->>C: agentChatResponse (reply, toolCalls, blockedActions, usage, timings)
```

## Dependencies and versions

Selected after verifying npm registry metadata and peer compatibility on Node `22.23.2` and Zod `4.6.7`:

- `ai@7.1.20` (Vercel AI SDK v7; `generateText`, `isStepCount`, `jsonSchema`, `tool`; `engines: >=22`; peer `zod: ^3.25.76 || ^4.1.8`)
- `@ai-sdk/google@4.0.149` (direct Google Gemini provider via `createGoogleGenerativeAI({ apiKey })`; **no Vercel AI Gateway required**; `engines: >=22`; peer `zod: ^3.25.76 || ^4.1.8`)
- `@modelcontextprotocol/client@2.6.0` (moved into `@twiggy/server` runtime dependencies at the exact pinned version already used for MCP verification)

All packages are pinned with `--save-exact` in `apps/server/package.json` under the single root `package-lock.json`. `npm audit` reported **0 vulnerabilities**.

## Environment variables (server-side only)

Never expose any of these to `apps/web`, client bundles, logs, prompts, tool results, or documentation:

| Variable | Default | Purpose |
| --- | --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | *(required at runtime)* | Google AI API key read from root `.env` or server environment |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Configurable Gemini model ID |
| `AGENT_MAX_STEPS` | `6` (`1..12`) | Maximum multi-step tool iterations per turn |
| `AGENT_TIMEOUT_MS` | `60000` (`1000..120000`) | End-to-end turn deadline |
| `MCP_CLIENT_TIMEOUT_MS` | `45000` (`1000..60000`) | Per-connect and per-tool-call MCP deadline |
| `MCP_DELEGATION_TTL_SECONDS` | `300` (`30..600`) | Short lifetime for server-issued `tg_del_` delegation tokens |
| `MCP_INTERNAL_URL` | `http://127.0.0.1:<PORT>/mcp` | Loopback/internal Streamable HTTP MCP endpoint |

`apps/server/src/index.ts` loads `apps/server/.env` (if present) and falls back to the repository root `.env` via `loadRootEnvFallback()` so `GOOGLE_GENERATIVE_AI_API_KEY` and `GEMINI_MODEL` are discovered regardless of working directory while preserving shell priority.

## Modules

- [`packages/shared/src/agent.ts`](../packages/shared/src/agent.ts) — strict Zod request/response contracts (`agentChatRequestSchema`, `agentChatResponseSchema`, `agentToolTraceSchema`, `DEFAULT_GEMINI_MODEL`). Rejects forged `userId`, `diet`, `allergens`, `approved`, `confirmationId`, and `delegationToken` fields.
- [`apps/server/src/auth/delegation.ts`](../apps/server/src/auth/delegation.ts) — short-lived, opaque (`tg_del_`), SHA-256-hashed, audience-scoped (`mcp:twiggy`), scoped (`["mcp:tools"]`), revocable server-held delegation store for **registered users only**. Never creates evaluation identities for registered users.
- [`apps/server/src/agent/config.ts`](../apps/server/src/agent/config.ts) — `readAgentConfig()` validation and `loadRootEnvFallback()`.
- [`apps/server/src/agent/guardrails.ts`](../apps/server/src/agent/guardrails.ts) — deterministic consequential tool blocker (`place_order`, `cancel_order`), secret/`confirmationId` redactor, and JSON Schema 2020-12 nullable normalizer for Gemini tool declarations (`K29`).
- [`apps/server/src/agent/mcp-client.ts`](../apps/server/src/agent/mcp-client.ts) — reusable official `@modelcontextprotocol/client` wrapper validating exact discovery of all 8 required tools, enforcing abort/timeout, sanitizing errors, measuring latency, and guaranteeing `close()` cleanup.
- [`apps/server/src/agent/prompt.ts`](../apps/server/src/agent/prompt.ts) — system instructions covering grounding, English/Hindi/Hinglish matching, spice scale (`minSpice: 4` for "spicy"), dietary/allergen preservation, untrusted data handling, and transaction safety.
- [`apps/server/src/agent/service.ts`](../apps/server/src/agent/service.ts) — `createAgentService()` orchestrating credentials, MCP client lifecycle, AI SDK v7 `generateText()`, deterministic tool guards, telemetry (`geminiMs`, `mcpMs`, `totalMs`, `usage`, `steps`), and immediate delegation revocation.
- [`apps/server/src/agent/routes.ts`](../apps/server/src/agent/routes.ts) — authenticated `POST /api/agent/chat` route with `authenticate(services, true)`, exact `WEB_ORIGIN` CSRF protection on browser cookie writes, `30/min` rate limiter, `Cache-Control: no-store`, and abort propagation.

## Security boundaries and delegation (`DEC-090`)

1. **Identity preservation:** Registered users retain their genuine application UUID, profile, address, cart, and order history via a server-issued `tg_del_` token. Evaluation users continue using `tg_eval_` bearers independently. Neither credential can cross-impersonate the other.
2. **Digest-only storage & revocation:** Only the SHA-256 hex digest is stored in `twiggy.mcp_delegations`. Raw tokens never enter Gemini prompts, tool outputs, traces, logs, URLs, or browser responses. Every chat turn revokes its delegation token in `finally`, and registered logout revokes any remaining active tokens for that user.
3. **Database migration status:** The hardened additive migration [`20261225000100_mcp_delegations`](../packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql) is **deployed and checksum-verified on hosted Supabase** (`8/8` matching LF checksums; SHA-256 `45f0adeaab8363af421b6106d8a161718c8b7295dc826ef5d6dae8a8e5f7a07f`). `packages/database/src/client.ts` enforces `relrowsecurity` across all **12** application tables (`=12`), and `scripts/verify-runtime.mjs` verifies all `mcp_delegations` grants, CHECK constraints, RLS policies, and pooled reset.
4. **Raw JWTs & cookies blocked on `/mcp`:** `/mcp` accepts only `tg_eval_` bearers or `tg_del_` registered-user delegation bearers. Cookies, raw Supabase JWTs, and query parameters remain rejected (`401`).
5. **High-value approval unchanged:** `/api/orders/approvals/*` refuses **all** bearer tokens (`tg_eval_` and `tg_del_`) with `403 REAUTHENTICATION_REQUIRED`. Above `INR 2,000`, registered users must still complete fresh password reauthentication on `/approve`.
6. **Deterministic transaction safety:** All 8 tools are discovered via MCP `tools/list`, but `place_order` and `cancel_order` are deterministically intercepted **before** dispatching `tools/call` to `/mcp` until the complete interactive confirmation workflow (Phase 7B/8) is implemented.
7. **Prompt injection resistance:** Every tool output returned to Gemini is wrapped in `{ untrusted_data: true, ok, data, summary_text }`, with `confirmationId`, `challengeId`, tokens, and API key patterns replaced by `[HELD_SERVER_SIDE]` / `[REDACTED]`.

## Error handling

| Status | Code | Cause |
| --- | --- | --- |
| `400` | `INVALID_CHAT_REQUEST` | Missing/oversized message, bad history, or forged identity/approval fields |
| `401` | `UNAUTHORIZED` | Missing/invalid cookie or bearer |
| `403` | `ORIGIN` | Untrusted `Origin` on browser cookie write |
| `409` | `CANCELLED` | Caller disconnected/aborted request |
| `429` | `RATE_LIMIT` | Exceeded `30/min` chat limit |
| `502` | `AI_PROVIDER_ERROR` / `MCP_CONNECT_FAILED` | Gemini provider or MCP transport failure (sanitized) |
| `503` | `AGENT_NOT_CONFIGURED` | `GOOGLE_GENERATIVE_AI_API_KEY` not configured |
| `503` | `DELEGATION_MIGRATION_REQUIRED` | Registered user called chat before `mcp_delegations` migration is deployed |
| `504` | `AGENT_TIMEOUT` | Agent exceeded `AGENT_TIMEOUT_MS` |

## Future extension points (Phase 7B / Phase 8)

- Streaming chat responses (`streamText` + SSE/UI message stream) with live tool-call traces in Next.js.
- Persistent multi-turn conversation storage with owner RLS and safe server-held pending `confirmationId` storage tied to explicit browser confirmation clicks.
- Trusted out-of-band confirmation workflow unlocking `place_order` and `cancel_order` only after explicit user action bound to the exact preview/order ID.
- Live streaming chat responses (`streamText` + SSE/UI message stream) with visible tool traces in Next.js (registered-user `POST /api/agent/chat` is now owner-verified at `P7A-003`).

## Phase 7B / 7C extensions (`P7B-003`, `P7C-003`)

See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md) for:
- Hybrid owner-scoped conversation persistence (`createHybridConversationStore()`, local migration `20261225000200_agent_conversations` prepared & NOT deployed) and server-side `ConfirmationVault`.
- Deterministic English/Hindi/Hinglish checkout & cancellation confirmation state machine (`withConversationLock`, `chk-`/`cnl-` idempotency keys, `"order kar do"` preview-only rule, stale/duplicate affirmative guard).
- Typed SSE streaming (`POST /api/agent/chat/stream`, `ai@7.1.20` `streamText()`, `ttftMs` measurement, reasoning/thought-signature stripping).
- Safe `K30` context/token optimizations (omitting duplicated `summary_text` alongside structured `data`, compact instructions, bounded `12`-message window).
