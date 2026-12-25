# Security design

M1–M5 define the required protections in the [brief](REQUIREMENTS.md). Local HTTP protections and hosted catalogue controls are implemented. Identity, catalogue eligibility and persistent cart safety validation (Phase 5A) are implemented. Phase 5B adds simulated checkout and owner-protected purchase receipts.

## Local Phase 1 controls

Express sets Helmet headers, allows the configured browser origin, caps JSON at 16 KiB and returns schema-checked responses. CORS limits browser reads and cannot authenticate a caller. Completion logs contain method, status and duration only. The health check is public and reports process health only. The web bundle exposes the public API origin. Keep all privileged keys and database URLs server-side.

## Hosted catalogue controls

The [catalogue](DATABASE.md) lives in twiggy. The inspected postgres owner has BYPASSRLS. Only maintenance uses this role through the session pooler. RLS is enabled on both tables, with no policy granting external access. Explicit revocations include PUBLIC, anon, authenticated and service_role. Express uses twiggy_runtime. Auth settings were unchanged. The Phase 4 SELECT policies scope catalogue reads to the active owner profile city. Column grants omit descriptions. Response allowlists also exclude descriptions, owner data and coordinates. The API rechecks each dish against the current profile and rejects userId in filters. A future write must reload state and repeat safety checks.

Only the database workspace reads root connection variables. Use the packaged CA and verify the Frankfurt host. Run administrative commands through the sanitized wrappers. Never paste driver logs, raw CLI output or environment values into tickets. Restrict Studio to a trusted workstation. GET /health/db intentionally exposes only binary connectivity state.

## Identity and authorization

The [authentication guide](AUTHENTICATION.md) covers the implemented session, evaluation and ownership rules. Browser cookie writes require the exact configured Origin. Strict HttpOnly cookies use Secure in production. Passwords and bearer values stay out of request logs. The evaluation API never stores a raw token. Shared strict schemas reject owner fields and unknown allergens. Per-IP limits apply before provider or issuance work. RLS adds protection against missing query filters. It trusts transaction-local settings supplied by Express. Never provide arbitrary SQL access. Test with the [restricted login](TESTING.md) after grants change.

### Future transport controls

- Validate bearer expiry, revocation, audience and scope on every MCP request. Validate HTTP Origin when supplied. Transport session IDs cannot establish identity. Derive owner from credentials and constrain every query, mutation, event subscription and memory lookup by that owner. Test guessed IDs across two users.
- Keep secrets in deployment configuration. Redact headers, addresses, confirmation values and personal data from traces, model context and evaluation artifacts. Bound body size, tool count, quantities, timeouts and retry attempts.

## Policy before any write

Use trusted catalog IDs and current stored profiles. Combine request exclusions with profile exclusions. For veg allow only veg, for Jain require veg and the Jain flag, for eggetarian allow veg and egg, and for nonveg permit all diet types subject to allergies. Check all allergen tags independently, including egg on nonveg items. Reject unknown safety metadata. An empty fixture list represents no declared allergens and cannot establish real kitchen safety.

Validate on add, replacement, quantity change, preview and placement. Require positive integral quantities, consistent restaurant, current availability and valid destination. Recompute prices and charges. Respect explicit caps including fees. Clarify profile budget conflicts before raising a limit. Do not infer consent from a higher spending request.

## Confirmation and replay

Preview returns a short-lived opaque ID and the itemized total, destination, ETA and required approvals. A cart, restriction, destination or price change invalidates it. Require a new affirmative user turn after preview and a separate affirmative step above ₹2,000. At exactly ₹2,000 ordinary confirmation still applies.

In a single transaction verify ownership, expiry, version, approvals and current policy, consume once, insert order and record PLACED. Reject concurrent replays and roll back on failure. No automatic placement retries after ambiguous network failures. Look up existing state first.

A bearer plus a preview ID proves access to the preview. It cannot prove that a human agreed. Genie should bind approval to an authenticated user event outside model arguments. For third-party clients evaluate a user-facing approval link or equivalent trusted interaction and test evaluator compatibility before fixing the protocol. Preserve the required tool contract. A model-supplied boolean alone is insufficient evidence.

## Untrusted content

Allowlist fields returned to the model. Omit free-form descriptions, render any visible text escaped and keep tool schemas and policy outside retrieved data. Never accept an address, authority, status or tool choice from restaurant text. Test the eight [hostile rows](DATASET_ANALYSIS.md) and novel wording. Detection patterns are for auditing only. Verify controls with [negative tests](TESTING.md).

## Phase 3 review

Reviewed bearer parsing and precedence, provider verification, active identities, evaluation digest lookup and revocation. The 32-byte bearer is returned once with no-store. Cookies are HttpOnly and SameSite Strict with separate paths, Secure in production. Origin checks protect browser writes. Logout clears both paths. A previously copied JWT may remain valid to expiry. The owner verified post-logout profile denial in the browser. Live expiry remains untested (K17).

Profile writes accept only editable fields. Owner checks, restricted grants and transaction-local RLS work together. The runtime check exercises cross-owner reads and writes and pooled reuse. Keep maintenance credentials outside deployed application configuration. Review the Git index and rebuilt web assets for configured secrets, token patterns, private keys and connection URLs before publication.

For P3-001 the targeted scan covered all 80 index files and 100 production static and rendered app files. No configured secrets, credential patterns or excluded files were flagged. Only the placeholder .env.example is tracked. The supplied data remains ignored.

## Phase 5A cart controls

Persistent carts enforce RLS on `carts` and `cart_items` scoped strictly to transaction-local `twiggy.owner`, with least-privilege column updates (immutable `id`, `user_id`, `cart_id`, `dish_id`, `created_at`) and no runtime `DELETE` on `carts`. Strict Zod schemas reject client-supplied `userId`, prices, subtotals, delivery fees, totals and approval flags. Every add, increase and replacement re-validates authoritative catalogue data for location, availability, diet, normalized allergens (failing closed on unknown dish allergen metadata when exclusions exist), single-restaurant ownership and explicit order budget inside a per-owner advisory-locked transaction. CORS now permits `DELETE` strictly from the configured `WEB_ORIGIN`. See [cart architecture](CART.md).

## Phase 5B · checkout trust boundary

The registered cookie and evaluation bearer share the same owner checks. Checkout uses an opaque preview digest, an owner-scoped conditional write and a unique purchase reference. Approval above ₹2,000 additionally requires a separate one-time challenge, exact amount, verified matching registered password login, exact origin and session cookie. Never pass passwords to a host, model or tool. Bearer-only high-value approval fails closed. Ordinary placement relies on the host to collect consent. Server verification of human intent remains limited. See [checkout](CHECKOUT.md).

Strict inputs, no-store responses, request metadata logging only, hashed keys and scoped snapshots limit disclosure. Treat names and labels as untrusted display text. Never log credentials, challenge IDs, confirmation IDs or replay bodies. Only order snapshots contain private delivery details beyond the existing profile. Apply a retention policy before production. A compromised runtime process can set the owner context itself. RLS complements the application checks and cannot establish human approval.

## P5B-002 review · 2026-12-24

Strict shared schemas reject caller-supplied approval flags. Repeating ordinary confirmation cannot approve the separate challenge. The server checks the authenticated owner, expiry, current profile, address, cart version and recalculated summary before consuming a preview. The same transaction writes immutable purchase snapshots and clears the cart. Keyed replay returns a completed response without another write. A consumed confirmation remains spent even if its replay key expires.

Owner PowerShell checks verified denial above ₹2,000. Registered high-value approval has mocked coverage only. Keep ordinary host assertions distinct from independent human evidence. Phase 6 must address [external approval](CHECKOUT.md) without an evaluator exception. Live Supabase session expiration and data retention decisions remain open in [known issues](KNOWN_ISSUES.md).

## Phase 5C · lifecycle and worker boundary

User cancellation updates only `(status, updatedAt, cancelledAt, cancellationReason, nextStatus, nextTransitionAt)` on owned `PLACED`/`ACCEPTED` orders via RLS `cancel_own_order`. `order_events` no longer uses a broad `FOR ALL` policy; runtime inserts are restricted to `PLACED` (`checkout`, `seq=1`) or `CANCELLED` (`user`, `previousStatus IN ('PLACED','ACCEPTED')`, `seq IN (2,3)`). The background simulator executes solely `twiggy.advance_due_orders(...)`, a `SECURITY DEFINER` function with locked `search_path = pg_catalog, pg_temp`, revoked from `PUBLIC`/`anon`/`authenticated`/`service_role`, granted `EXECUTE` only to `twiggy_runtime`, returning a linkable order UUID, two statuses and a timestamp (no owner IDs, addresses, items, totals or credentials). Trigger `twiggy.enforce_order_update()` blocks immutable snapshot edits, backward/skipped transitions and edits to terminal orders. See [order lifecycle](ORDER_LIFECYCLE.md).

### Independent review · Codex · 2026-12-24

The original privileged worker trusted a caller clock. A second gap allowed a cancellation-shaped history row without cancellation. Both were SQL privileges, with no public status setter found. The [corrective migration](../packages/database/prisma/migrations/20261224000500_lifecycle_guards/migration.sql) uses database time and immutable stage gaps, tightens event RLS, seals lines after placement and requires corresponding events at commit. The trigger-only definer `require_transition_event` can see the transaction's pending events when the original definer has already returned. Direct invocation is revoked from runtime and API roles. Both definers qualify application tables and set `pg_catalog, pg_temp`.

Treat the restricted login as trusted server infrastructure. The server sets transaction-local ownership after authentication. The role can set this context itself and an ownerless worker can advance due orders globally. Never expose arbitrary SQL, the worker, or returned order IDs through a tool. A future transport must pass verified context through the same services. Browser writes also require a trusted origin. No new authentication credentials or administrative grants were needed.

Startup diagnostics use allowlisted codes, stage, PID and port. No raw connection errors, configuration values, cancellation text or tokens belong in diagnostics. The live PowerShell check refuses redirects and attempts revocation even after partial issuance. See [test evidence](TESTING.md).

### P5C-002 final audit · Google Antigravity · 2026-12-24

Independently confirmed all live `pg_proc`, `pg_trigger`, and `pg_policies` definitions in Supabase match `20261224000400_order_lifecycle` and `20261224000500_lifecycle_guards`, verified zero anomalies across hosted orders/events, and verified `npm.cmd run test:runtime` passes on the final rerun. All open limitations (`K17`, `K20`, `K22`, `K23`/`DEC-053`, `K24`, `K25`, `K27`) remain accurately documented.

## Phase 6A · remote protocol boundary

At /mcp the only accepted credential is the existing evaluation bearer. Validate exact authority and any Origin, deny query strings, check the peer quota and validate the bearer before parsing the JSON body. Keep private headers out of the SDK request, tools and logs. The stateless SDK cannot use a session ID as authority. No registered MCP delegation or full OAuth support is claimed.

See [MCP security and limits](MCP.md) for scoped CORS, proxy configuration, bounded requests and cancellation. Do not grant arbitrary SQL, simulator, admin, debug or profile-write tools. The four commerce tools reload the owner profile and exclude untrusted descriptions, street data and private evidence. DEC-070 proposes a trusted pairing path under DEC-053. Bearer-only high-value placement remains blocked and takes no evaluator exception. Rate limits are process-local. Review TLS, edge quotas, authenticated delegation and cancellation-safe writes before deployment.

### P6A-002 independent audit · Google Antigravity · 2026-12-24

Verified `headersDistinct` single-value enforcement on `Host`, `Origin` and `Authorization`, exact authority/origin allowlists, query-string rejection (`400`), `inflate: false` decompression guard, `16 KiB` body cap, `240/min` peer rate limit ignoring spoofed `X-Forwarded-For`, `32` concurrent cap, `authorization`/`cookie` stripping before `handler.fetch`, zero cookie/JWT/session-ID fallback, disabled SDK logger, and zero credential leaks in `verify-mcp.mjs` or Inspector `1.0.9` CLI checks (unauthenticated request rejected with `-32000 Unauthorized`, temporary token revoked). No auth/profile caching added (`DEC-071`).

## MCP commerce boundary · P6B1-001

The HTTP controller and SDK mcpReq signal are checked on both sides of the profile await. Cart transactions reload owner state under locks. A lost reply does not roll back a committed edit. Request keys are optional, scoped to owner and operation, and never generated by the adapter. The four tools cannot change a profile, address, restaurant availability or approval, or create an order. There is no direct Prisma or HTTP access from the tools.

Catalogue queries select specific fields. Public schemas exclude descriptions, opening-hour prose, owner IDs, internal cart IDs and address data. Short name and cuisine labels remain untrusted data, with conservative character and directive checks and an ID or generic fallback. Text summaries only interpolate IDs, codes and computed facts. Never treat label checks as a complete language classifier or pass display strings into system instructions. The SDK tests include all eight hostile descriptions plus independent malicious names and hours. Any future host still needs an explicit consent boundary.

Only known business codes receive fixed messages. Conflict schemas strip unexpected keys and suppress malformed details. Unknown failures become INTERNAL_ERROR. Details never grant permission to discard a cart, drop a restriction, raise a budget or proceed to checkout. Responses and replay records contain owner-specific dietary information, so keep them private. K15 and K24 retention review applies. DEC-053 and the unapproved pairing proposal DEC-070 remain intact.

### P6B1-002 independent audit · Google Antigravity · 2026-12-24

Verified strict schemas reject forged owner/price/approval fields and invalid action combinations; `toolFailure()` strips unallowlisted keys and omits `structuredContent` on errors while keeping full safe JSON in `content` and `_meta.error`; `effectiveDiet`/`excludedAllergens` stay optional for historical replay compatibility; Inspector v2.20.0 CLI rejected unauthenticated requests (`exit=3 auth_required`) and returned `isError: true` (`exit=5`) for budget, allergen and diet rejections with zero leakage. No production code modified.

## MCP confirmation boundary · P6B2A-001

Treat structuredContent.confirmationId and the corresponding place_order input as private bearer-bound capabilities. The response text, errors, placement receipt, request metadata logs, storage and replay body exclude the raw ID. Never put it in query strings, traces, telemetry, frontend logs, screenshots or model-visible conversation. Trusted hosts should retain it server-side and bind a fresh user action to the displayed terms. A third-party host can forward structured data and arguments to a model or its logs. The MCP server cannot enforce downstream redaction. A valid ID shows access to an active preview. It cannot authenticate a human decision.

Checkout returns a city and simulation flag only. Street, label and coordinates are omitted. Menu text and display names have no authority. Both request signals are checked before starting service work. Losing the connection can leave a committed purchase. Recover using the same key and input. A fresh preview after an uncertain outcome risks a new transaction. Resolve the earlier outcome first. Never infer extra approval from retries. External high-value completion is blocked until the independently reviewed [6B-2C flow](MCP.md#dec-053--separate-human-approval-above-inr-2000).

### P6B2A-002 independent audit · Google Antigravity · 2026-12-25

Independently confirmed `confirmationId` stays out of `content`, receipts, logs, storage and replay bodies; `owner` + `digest` equality hides foreign and unknown IDs behind `INVALID_CONFIRMATION`; `place()` atomically consumes confirmations under profile (`1`) and cart (`2`) locks, verifies `deleteAllItems` count, resets cart/restrictions and stores replay rows; `> INR 2,000` remains fail-closed without independent registered approval (`DEC-053`, `DEC-070`, `K23`). No production security logic modified; `DEC-081` adjusted human-readable empty-cart/null-subtotal text only.

## MCP lifecycle boundary · P6B2B-001

`track_order` is strictly read-only (`RepeatableRead`, owner RLS) and omits `delivery.label`, street/coordinates, `nextStatus`, and `nextTransitionAt` so clients cannot leak address labels or fabricate countdowns from simulator deadlines. `cancel_order` requires an exact UUID `orderId`, enforces `PLACED`/`ACCEPTED` server-side under owner locks, returns identical `ORDER_NOT_FOUND` for foreign and unknown orders, treats `reason` (1–300 chars, rejecting ASCII control chars `< 32` and `127`) and catalogue names strictly as untrusted data (never interpolated into prose headlines), never advances the simulator directly, never claims real payment/refund processing, and never exposes internal worker identifiers, confirmation IDs, credentials or SQL errors. Tool descriptions instruct agents to confirm intent on cancellation, while backend state and ownership checks remain authoritative.

## High-value browser approval boundary · P6B2C-001

`/approve` never accepts query parameters, never approves on load or via `GET`, and never receives `confirmationId`, `challengeId`, `address.text`, or coordinates. All three `/api/orders/approvals/*` endpoints refuse evaluation bearers (`403 REAUTHENTICATION_REQUIRED`), enforce `Cache-Control: no-store`, exact `WEB_ORIGIN` CSRF protection on writes, and a shared `10/min` rate limiter. `approvePending` requires fresh Supabase password reauthentication matching `state.subject`, mandatory logout of the temporary session, exact integer `amount === p.total > 2000`, full `snapshot()` revalidation, and conditional `updateMany` guarded by PostgreSQL CHECK constraints. Evaluation bearer-only MCP clients cannot bind to registered accounts or self-approve above INR `2,000` (`DEC-086`, `DEC-087`). `P6B2C-002` adds dataset-grounded `50 km` city serviceability checks (`422 DELIVERY_LOCATION_UNSERVICEABLE`, `DEC-089`) and recommends short-lived audience-bound delegation for Phase 7A (`DEC-090`).

## AI agent & MCP delegation boundary · Phase 7A (`P7A-001`)

- **API keys server-side only:** `GOOGLE_GENERATIVE_AI_API_KEY` is read exclusively server-side (`readAgentConfig`, root `.env` fallback) and never exposed to `apps/web`, responses, logs, prompts, or tool outputs.
- **No MCP bypass:** Genie connects solely through `@modelcontextprotocol/client@2.6.0` over Streamable HTTP `/mcp` — zero direct commerce, Prisma, or REST loopback shortcuts.
- **Strict delegation isolation (`DEC-090`–`DEC-092`):** `tg_del_` credentials are restricted strictly to `registered` owners (DB-level `users.kind = 'registered' AND active = true` in `issue_delegation`), `audience = 'mcp:twiggy'`, `scope = ARRAY['mcp:tools']`, `30–600s` TTL (`<= 10 min` DB CHECK), SHA-256 digest storage, immediate revocation in `finally` (and unconditional best-effort `revokeAllForUser` on registered logout), and `401` refusal on every REST endpoint (including `/api/profile`, `/api/cart`, `/api/agent/chat`, and `/api/orders/approvals/*`). Raw Supabase JWTs and cookies stay `401` on `/mcp`. Owner browser check (`P7A-003`) confirmed `2/2` delegations revoked and `0` active.
- **Deterministic consequential tool blocking (`DEC-093`):** Although all 8 tools are discovered via `tools/list`, `place_order` and `cancel_order` are deterministically blocked before calling MCP until explicit out-of-band confirmation is implemented (Phase 7B/8). Zero automatic order placement.
- **Prompt injection & secret redaction:** Tool outputs returned to Gemini are wrapped in `{ untrusted_data: true, ... }`, with `confirmationId`, `challengeId`, bearer/delegation tokens, and `AIza...` patterns replaced by `[HELD_SERVER_SIDE]` / `[REDACTED]`. `POST /api/agent/chat` rejects forged `userId`, `diet`, `allergens`, `approved`, `confirmationId`, and `delegationToken` fields (`400`), enforces `WEB_ORIGIN` CSRF protection on browser cookie writes, `Cache-Control: no-store`, and `30/min` rate limiting.

## Multi-turn authorization & streaming boundary · Phases 7B / 7C (`P7B-003`, `P7C-003`)

- **No plaintext capabilities in DB or model context:** `ConfirmationVault` holds raw `confirmationId` exclusively in expiring server memory; PostgreSQL conversation context stores only SHA-256 `confirmationDigest`.
- **Deterministic transaction gates (`DEC-096`):** Gemini cannot self-authorize `place_order` or `cancel_order`. Execution requires exact 1 unexpired pending target + unambiguous English/Hindi/Hinglish affirmative (rejecting negative, conditional, question, dual-pending, and injection text; excluding `"order kar do"`). Per-conversation mutex + deterministic `chk-`/`cnl-` idempotency keys block races and replays.
- **High-value `/approve` preserved:** Chat text claiming approval is never trusted; `> INR 2,000` still requires DB-verified `/approve` approval (registered users only; evaluation stays fail-closed). Passwords are never requested in chat.
- **Safe streaming (`DEC-097`):** `POST /api/agent/chat/stream` skips Gemini reasoning/thought signatures, redacts text deltas, validates every SSE event against `agentStreamEventSchema`, and never auto-replays mutations on disconnect.
- **Conversation isolation:** Every conversation CRUD/chat/stream route enforces `userId === owner` (`404` for foreign/unknown IDs) and ignores untrusted client system/tool history.
