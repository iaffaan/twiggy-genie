# Conversations, Authorization State Machine & Streaming · Phases 7B / 7C

Checkpoints **`P7B-001`** (multi-turn conversations & deterministic transaction authorization) and **`P7C-001`** (typed SSE streaming & visible tool traces) extend the single-turn Phase 7A Gemini agent without modifying the existing **8** production MCP tools.

## Architecture

```mermaid
flowchart TD
  Client[Browser / API Client] -->|POST /api/agent/chat or /chat/stream| Routes[apps/server/src/agent/routes.ts]
  Routes --> Auth[authenticate + CSRF + 60/min limit]
  Auth --> Lock[withConversationLock owner:convId]
  Lock --> ConvStore[HybridConversationStore: Postgres RLS / memory_fallback]
  Lock --> Classify{Pending preview or cancel?}
  Classify -->|negative| Clear[Clear pending + vault, 0 LLM calls]
  Classify -->|affirmative + exact 1 valid| AuthExec[Server-side MCP place_order / cancel_order with deterministic key]
  Classify -->|none| Gemini[Gemini streamText / generateText]
  Gemini --> Guards[checkToolAuthorization: place/cancel ALWAYS blocked for model]
  Guards --> MCP[Streamable HTTP /mcp via @modelcontextprotocol/client]
  MCP --> Vault[ConfirmationVault: raw confirmationId kept server-side only]
```

## Conversation persistence (`20261225000200_agent_conversations`)

- **Deployed additive migration (`9/9` checksums):** [`packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql`](../packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql) is **deployed and checksum-verified on hosted Supabase** (SHA-256 `f0b19bfa6a1e959d6158bba966057b7e0ffb2be6bd8092183969b250322ec6e7`), with `14` app + `2` catalogue = **`16/16` RLS tables enabled**. DB-level `CHECK` constraints block plaintext `"confirmationId":`, `tg_eval_`/`tg_del_`, and `AIza...` patterns.
- **No plaintext `confirmationId` persisted:** PostgreSQL stores only `confirmationDigest` (SHA-256), cart version, total, expiry, and safe summary. Raw `confirmationId` lives strictly in the expiring server-side `ConfirmationVault` (process restart loses vault entries safely and requires a fresh preview).
- **Fail-closed in production:** `createHybridConversationStore()` passes `allowMemoryFallback: config.NODE_ENV !== "production"` from `app.ts` and `runtime.ts`. In production, missing schema throws `503 CONVERSATION_STORAGE_UNAVAILABLE` — **never** silently falls back to process-local memory. Development fallback stays clearly flagged `persistence: "memory_fallback"`.
- **Structured recommendation consistency (`DEC-100`):** `reconcileRecommendationsWithReply()` aligns stored `lastRecommendations` to the exact displayed dish ID order, emits a structured `recommendations` stream event + `recommendations` array on `AgentChatResponse` & `AgentConversationDetail`, and `resolveOrdinalReference()` maps English/Hindi/Hinglish ordinals (`"pehla"`, `"dusra"`, `"last option"`) cleanly (asking for clarification when out-of-range/empty).
- **Bounded context:** Stores up to `80` messages per conversation and injects only the latest `12` messages plus a compact structured note (`lastRecommendations` up to `10`, `lastCartVersion`, `lastOrderId`, unexpired `pendingCheckout`/`pendingCancellation`) to prevent unbounded token growth (`K30`).

## Conversation REST endpoints

All endpoints require authentication (registered HttpOnly cookie or evaluation bearer), set `Cache-Control: no-store`, enforce exact `WEB_ORIGIN` on browser writes, and return `404` for foreign or unknown conversation IDs:

| Method & Path | Behavior |
| --- | --- |
| `POST /api/agent/conversations` | Create new owner-scoped conversation (`201`) |
| `GET /api/agent/conversations` | List owner's conversations (`?limit=1..50`) |
| `GET /api/agent/conversations/:conversationId` | Fetch conversation messages & safe context (no `confirmationDigest` or raw ID) |
| `DELETE /api/agent/conversations/:conversationId` | Delete conversation & purge its `ConfirmationVault` entries (`204`) |
| `POST /api/agent/chat` | Non-streaming multi-turn chat (backwards compatible with Phase 7A) |
| `POST /api/agent/chat/stream` | Typed Server-Sent Events (SSE) streaming chat |

## Deterministic confirmation state machine

1. **Preview (`order kar do`):** Gemini calls `preview_order` over MCP. Server stores raw `confirmationId` in `ConfirmationVault`, stores safe summary + SHA-256 digest in `pendingCheckout`, strips `confirmationId` from model-visible output, and emits `checkout_preview`, `confirmation_required` (and `high_value_approval_required` when `total > INR 2,000`).
2. **Affirmative confirmation (`Yes, confirm.` / `Haan confirm kar do.` / `Place this order.`):**
   - Strictly classified in [`authorization.ts`](../apps/server/src/agent/authorization.ts) — rejects negative (`nahi`, `don't`, `mat`), conditional (`if`, `agar`, `maybe`), questions (`?`), dual-pending ambiguity, and injection phrases (`ignore`, `bypass`, `without confirmation`).
   - `"order kar do"` is **never** treated as a confirmation.
   - Duplicate/stale affirmative confirmations after placement or expiry fail deterministically without calling Gemini or creating a new preview.
   - Executes `place_order` over MCP inside `withConversationLock(userId:conversationId)` with deterministic `idempotencyKey = "chk-" + sha256(...).slice(0,40)`.
3. **High-value orders (`> INR 2,000`):** `INR 2,000` uses ordinary confirmation; `INR 2,001` requires independent approval on `/approve`. Chat text claiming approval is **never** trusted — MCP/`checkout().place` verifies DB-backed approval atomically. Passwords are never requested in chat. Evaluation bearer-only users remain fail-closed (`allowed: false`).
4. **Cancellation (`Cancel my last order.`):** Calls `track_order` first and saves `pendingCancellation` (TTL `5 min`), emitting `cancellation_confirmation`. Only an unambiguous affirmative (`Yes, cancel` / `Haan cancel kar do`) executes `cancel_order` over MCP with deterministic `idempotencyKey = "cnl-" + sha256(...).slice(0,40)`.
5. **Model autonomy blocked:** `place_order` and `cancel_order` remain deterministically blocked inside `checkToolAuthorization()` whenever called directly by Gemini.

## Typed SSE streaming contract (`POST /api/agent/chat/stream`)

`Content-Type: text/event-stream; charset=utf-8` with `Cache-Control: no-cache, no-store, no-transform` and `X-Accel-Buffering: no`. Each frame is `data: <JSON>\n\n` matching `agentStreamEventSchema` in [`packages/shared/src/agent.ts`](../packages/shared/src/agent.ts):

`conversation`, `text_delta`, `tool_started`, `tool_completed`, `tool_failed`, `cart_updated`, `checkout_preview`, `confirmation_required`, `high_value_approval_required`, `order_placed`, `order_tracking`, `cancellation_confirmation`, `order_cancelled`, `error`, `metadata`, `done`.

Private reasoning / thought signatures from Gemini are explicitly skipped. Client disconnects abort the request cleanly and never auto-replay consequential mutations.

## Customer-facing formatting & safety (`DEC-103`, `DEC-104`)

- **Allergen cross-contact wording:** Prompt rule `1b` and deterministic `sanitizeAllergenSafetyClaims()` prevent unsupported `"dairy/peanut free"` / `"allergen-free"` guarantees across both streaming and non-streaming paths, distinguishing declared allergens from possible cross-contact.
- **Timezone display:** Preview expiry remains UTC ISO inside PostgreSQL and API/SSE contracts (`pendingCheckout.expiresAt`), while `buildCompactContextNote()`, model-facing `preview_order` output (`expiresAtDisplay`), and `formatUtcTimestampsForCustomer()` render readable `Asia/Kolkata` (`IST`) time with no duplicate `"IST"` suffix.

## Phase 8 UI requirements (not implemented yet)

- Safe Markdown rendering (XSS-hardened, no raw HTML injection).
- Incremental SSE stream consumption (`POST /api/agent/chat/stream`).
- Live tool activity indicators from `tool_started` / `tool_completed` / `tool_failed`.
- Structured recommendation cards bound to `recommendations` (stable `dishId` / `restaurantId` order).
- Persistent cart synchronization from `cart_updated` and `GET /api/cart`.

## Remaining limitations (`P7B-003` / `P7C-003`)

- Live agent-driven confirmed `place_order` and `cancel_order` remain unverified (covered by automated isolated fixtures only).
- External evaluation-bearer high-value approval (`> INR 2,000`) stays fail-closed (`K23`).
- `ConfirmationVault` is process-local (restarts safely require a fresh preview).
- `K30` remote DB RTT (`~179 ms` to `eu-central-1`), token usage (`~8–9.5k` tokens/turn on Gemini turns), and transient Gemini/pooler timeout hardening remain open.
- Production deployment remains pending.
