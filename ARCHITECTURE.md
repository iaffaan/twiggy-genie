# Twiggy Genie architecture

**Phase 1** adds a Next.js health page, Express API and shared Zod contracts alongside the [offline analyzer](scripts/analyze_dataset.py). Phase 2 adds the [database workspace](docs/DATABASE.md), a dedicated twiggy schema in Supabase hosted PostgreSQL and a lazy Prisma 7 client. Express exposes GET /health/db. CLI ingestion and verification are separate from startup. Phase 3 adds [Express authentication](docs/AUTHENTICATION.md), a restricted PostgreSQL runtime and shared profile contracts. Browser requests use HttpOnly cookies with Supabase verification. Public evaluation issuance creates fresh application users with hashed credentials. Both resolve to a typed owner before profile operations. Maintenance has separate database access. Phase 4 routes use [@twiggy/commerce](docs/COMMERCE.md) for owner-scoped catalogue reads, per-item eligibility, deterministic estimates and paged projections. Phase 5A extends `@twiggy/commerce` and Express with [persistent single-restaurant carts](docs/CART.md), deterministic dietary/allergen/budget safety validation, optimistic versioning, atomic replacements and RLS-protected `carts` and `cart_items` tables. Phase 5B adds [transactional checkout](docs/CHECKOUT.md) in the same workspace. One restricted Prisma transaction coordinates confirmation, frozen receipt and line snapshots, PLACED event, cart reset and replay. Phase 5C adds [order lifecycle, tracking, history, transactional cancellation and the persistent simulator](docs/ORDER_LIFECYCLE.md) with hardened `SECURITY DEFINER` worker advancement (`FOR UPDATE SKIP LOCKED`), immutable event history and defense-in-depth database triggers. The [brief](docs/REQUIREMENTS.md) owns the contract. The following future capabilities and policies are team proposals.

## Components and trust boundaries

```mermaid
flowchart LR
  Browser -->|HttpOnly session, chat SSE, cart & /approve| Web[Next.js 16 Web UI]
  Web -->|REST + SSE credentials: include| ExpressAPI
  Client[External MCP client] -->|evaluation bearer| MCP
  Eval[Evaluation runner] -->|fresh profile & bearer| ExpressAPI
  subgraph Backend["Express Backend (apps/server)"]
    ExpressAPI[REST API & /api/agent/*] --> Agent[Genie Agent Service]
    Agent <-->|streamText / generateText| Model[Gemini via Vercel AI SDK]
    Agent -->|delegation / eval bearer| MCP[Streamable HTTP /mcp]
    ExpressAPI --> Core[User-scoped commerce services]
    MCP --> Core
    Simulator[Order simulator] --> Core
    Core --> Store[Prisma ORM]
  end
  Store --> DB[(Supabase PostgreSQL · RLS)]
  Seed[Validated JSON seed] --> DB
```

Use one modular TypeScript workspace with separate web and backend builds. Keep the MCP transport and REST routes in one Express process so both invoke identical commerce rules. Share Zod contracts across boundaries. Keep database access, credentials and the Gemini adapter server-side. The agent can only call the external tool interface for commerce operations. Browser state mirrors authoritative cart responses.

- **Web** — Next.js, Tailwind CSS, shadcn/ui and Motion for chat, accessible approval controls, trace summaries and live cart. Stream agent responses and handle disconnects without replaying writes.
- **Commerce** — identity, profile, search, menu, cart, preview, order and tracking services. Search uses checked whole INR amounts, zero baseline delivery charge and Haversine travel at 20 km/h. Introduce an explicit minor-unit conversion if fractional charges become necessary. Single-restaurant carts use one delivery fee and the slowest preparation time plus travel. See [checkout](docs/CHECKOUT.md) for the approval boundary and Phase 6 external-host requirement.
- **MCP** — official TypeScript SDK, per-request authorization and typed results at `/mcp`. Keep the eight required names. Use add_to_cart for edits and replacement (DEC-073). DEC-070 pairing remains proposed.
- **Persistence** — Supabase hosted PostgreSQL through Prisma. Keep historical order prices and chosen address independent of later catalog or profile edits. A restartable simulator advances due orders conditionally so two ticks cannot skip stages.
- **Hosting** — evaluate Vercel for web and Railway or Render for the persistent backend. Test HTTP streaming, proxy buffering, client timeouts, database connection limits and restart behavior before choosing hosts.

## Conceptual relationships including future commerce

```mermaid
erDiagram
  USER ||--|| PROFILE : has
  USER ||--o{ ADDRESS : saves
  USER ||--o{ TOKEN : owns
  USER ||--o{ CART : owns
  RESTAURANT ||--o{ DISH : serves
  RESTAURANT ||--o{ CART : supplies
  CART ||--o{ CART_ITEM : contains
  DISH ||--o{ CART_ITEM : identifies
  CART ||--o{ PREVIEW : versions
  PREVIEW ||--o| PURCHASE : authorizes
  USER ||--o{ PURCHASE : owns
  PURCHASE ||--|{ ORDER_ITEM : snapshots
  DISH ||--o{ ORDER_ITEM : identifies
  PURCHASE ||--|{ STATUS_EVENT : records
```

Preserve source IDs as keys. Model one restaurant per active cart initially. Bind each preview to the owner, cart version, profile version, destination, totals and expiry. Enforce one purchase per preview in storage. Index owner lookups, restaurant menus and pending simulator transitions. Validate any further indexes with measured queries.

## Identity and data flow

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Identity API
  participant M as MCP
  participant S as Commerce services
  participant D as Database
  C->>A: Login or POST /api/eval/token with profile
  A->>D: Verify login or create fresh eval principal
  A-->>C: Session or scoped bearer
  C->>M: Initialize, discover and invoke with bearer
  M->>S: Validated input and authenticated principal
  S->>D: Owner-scoped read or guarded transaction
  D-->>S: Authoritative state
  S-->>M: Typed result
  M-->>C: Structured content or safe error
```

Genie exchanges the authenticated web session for server-held user credentials. External clients present their own bearer. Never send tokens to the model. See [execution detail](docs/FLOW.md), [trust limits](docs/SECURITY.md) and [evaluation design](docs/EVALUATION.md).

## Compatibility review

Local Node 22.23.2 clears the [Next.js minimum of 20.9](https://nextjs.org/docs/app/getting-started/installation), [Express 5 minimum of 18](https://expressjs.com/en/starter/installing.html) and [Prisma’s Node 22 range starting at 22.12](https://www.prisma.io/docs/orm/reference/system-requirements). Prisma lists TypeScript 5.4+ for TS users. These are runtime checks against published requirements only.

See [workspace checks](docs/TESTING.md) for local verification. Before later phases review remaining peers. Check the [official MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) and Zod schema compatibility, AI SDK and Gemini provider pairing, Next/React UI peers, Prisma client generation and Vitest, Supertest and Playwright support. Verify Node runtime routes for server libraries and test deployment runtimes separately. Hosted compatibility is unverified.

## Time and lifecycle authority · DEC-061 to DEC-065

PostgreSQL decides which scheduled transitions are due using statement time. Checkout stores each purchase's deadlines as an initial instant and three immutable delays. Order changes and corresponding events commit together. A repeatable snapshot keeps tracking consistent during progression. The server starts its poller only after a successful bind and drains it on shutdown.

Keep absolute times as UTC instants in PostgreSQL (`timestamptz(3)`), backend comparisons and ISO 8601 API output (`Z`). Use [formatCustomerTime](packages/shared/src/time.ts) for customer-facing times in future web, conversational and tracking responses. Default to India Standard Time via `Asia/Kolkata`. Evaluate opening hours and time-of-day recommendations against the restaurant's local IANA zone when those features are implemented. Never shift persisted timestamps for presentation.

## Implemented MCP transport and adapters · Phase 6B-2B

[The Express adapter](apps/server/src/mcp/http.ts) shares the backend listener and shutdown lifecycle. Each authenticated exchange creates an official SDK server with a request-local identity and fresh profile loader. The registry advertises all **eight** required production tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. A registrar injected by tests replaces the production registry for that app only. Both legacy initialization over Streamable HTTP and modern per-request discovery are supported. See [MCP](docs/MCP.md) for versions, trust boundaries and tool traceability. Catalogue discovery keeps one qualifying example from each matching group. All five cart actions run through the same owner-locked cart service as REST. Commerce stays independent of transport. No HTTP loopback, direct database tool or new server process is needed.

The [checkout adapter](apps/server/src/mcp/checkout.ts) and [lifecycle adapter](apps/server/src/mcp/lifecycle.ts) share the exact `checkout()` and `createOrderLifecycleService()` instances with Express order routes. Both derive identity from the authenticated request and skip redundant preliminary profile lookups because services reload owner state under locks. `track_order` runs in `RepeatableRead` isolation without mutating state or exposing `delivery.label` or `nextTransitionAt`. `cancel_order` enforces `PLACED`/`ACCEPTED` only, uses conditional `UPDATE` + single retry against concurrent simulator progression, records `order_events` atomically, supports keyed replay (`operation: "cancel"`), and advertises `idempotentHint: false` truthfully. For registered users, high-value orders (`> INR 2,000`) use the zero-migration `/approve` Next.js page backed by cookie-only, `WEB_ORIGIN`-checked `/api/orders/approvals/{pending,approve,reject}` routes and fresh Supabase password reauthentication (`DEC-086`, `DEC-087`, owner-verified at `P6B2C-002`). Shared city-serviceability helpers (`packages/shared/src/location.ts`, default `50 km` via `MAX_SERVICE_RADIUS_KM`) enforce `DELIVERY_LOCATION_UNSERVICEABLE` across profile updates, discovery, cart mutations/pricing, and checkout (`DEC-089`). Evaluation bearer-only MCP clients remain fail-closed above INR `2,000`; Phase 7A deploys server-side registered-user MCP delegation (`20261225000100_mcp_delegations`, `DEC-090`, `DEC-092`).

## Implemented Gemini AI agent foundation · Phase 7A (`P7A-001`)

`POST /api/agent/chat` runs inside Express using `ai@7.1.20` (`generateText`, `isStepCount`, `jsonSchema`, `tool`) and `@ai-sdk/google@4.0.149` (`createGoogleGenerativeAI`, default `GEMINI_MODEL=gemini-3.1-flash-lite`, zero Vercel AI Gateway). It connects **exclusively** through `@modelcontextprotocol/client@2.6.0` to `/mcp` using either the request's server-held `tg_eval_` bearer or (for registered cookie sessions) a short-lived, SHA-256-hashed, audience-scoped (`mcp:twiggy`), immediately revoked `tg_del_` delegation credential persisted in RLS-protected `twiggy.mcp_delegations`. Consequential tools (`place_order`, `cancel_order`) are discovered during `tools/list` validation and deterministically blocked server-side before hitting `/mcp`. See [AI_AGENT.md](docs/AI_AGENT.md).

## Multi-turn conversations, confirmation & SSE streaming · Phases 7B / 7C (`P7B-003`, `P7C-003`)

`POST /api/agent/conversations`, `GET/DELETE /api/agent/conversations/:id`, `POST /api/agent/chat`, and `POST /api/agent/chat/stream` share `createHybridConversationStore()` (RLS-backed Postgres when `20261225000200_agent_conversations` is deployed; owner-isolated `memory_fallback` on `P2021`) and `ConfirmationVault` (raw `confirmationId` never persisted plaintext or sent to Gemini/browser). Deterministic authorization (`authorization.ts`) gates `place_order`/`cancel_order` behind unambiguous subsequent user confirmation, per-conversation mutex, and stable `chk-`/`cnl-` idempotency keys. Streaming uses `ai@7.1.20` `streamText()` over SSE with strict `agentStreamEventSchema` events and zero reasoning/secret leakage. See [CONVERSATIONS_STREAMING.md](docs/CONVERSATIONS_STREAMING.md).

## Evaluation Walkthrough Answers

- **Why do confirmation IDs live in code (not model context)?** Models are probabilistic and vulnerable to prompt injection, hallucination, or forged tool arguments. Keeping `confirmationId` strictly inside server-side `ConfirmationVault` (persisting only its SHA-256 digest in `agent_conversations.context`) guarantees Gemini can never read, fabricate, replay, or self-authorize `place_order` or `cancel_order`. Placement only fires when deterministic backend code verifies an unambiguous subsequent user turn in the same authenticated conversation, cart version, and expiry window.
- **How does the agent decide whether to ask vs act?**
  - **Act directly (read-only / reversible):** Searches menus using the saved profile city, diet, and allergens automatically (`search_restaurants`, `get_menu`, `view_cart`, `track_order`), and executes unambiguous single-item quantity edits (`"make it two"`, `"one more"`, `"ek aur"`) through real MCP tools (`view_cart` → `add_to_cart(action:"set")`).
  - **Ask / clarify first:** Ambiguous ordinal references (e.g., no prior list shown), cross-restaurant switches (`CART_RESTAURANT_CONFLICT` prompts the customer naturally without silently clearing the cart), missing dish/budget details, all order placements (`preview_order` first → explicit confirmation turn), all cancellations (`track_order` first → explicit confirmation turn), and any order strictly above INR `2,000` (requires independent password reauthentication on `/approve`).
- **Code-level guardrails:**
  - Restricted PostgreSQL runtime role (`twiggy_runtime`) with `16/16` RLS tables scoped to transaction-local `twiggy.owner`.
  - Strict Zod schemas rejecting forged `userId`, prices, totals, or approval flags on every REST and MCP boundary.
  - Deterministic `restrictions()` / `eligibility()` policy engine enforcing diet, strict `vegType`, allergen exclusions, city serviceability (`50 km`), explicit budgets, and `Hard Constraint > Memory` preference precedence.
  - Untrusted-data wrapping (`untrusted_data: true`), cross-contact allergen wording enforcement (`DEC-103`), terminal business-error stopping, per-conversation locking, idempotency keys, and `TRUST_PROXY` / Helmet / Next.js security headers (`DEC-109`).

## Data Model

Unlike the conceptual `erDiagram` above (which omits MCP delegation, idempotency, and agent conversation tables), the **implemented** Prisma schema ([schema.prisma](packages/database/prisma/schema.prisma)) defines **16 tables** in the dedicated PostgreSQL `twiggy` schema with **5 enums** (`Diet`, `IdentityKind`, `Preference`, `OrderStatus`, `OrderTransitionSource`). Runtime traffic connects as the restricted `twiggy_runtime` role with RLS enabled across all 16 tables, scoping owner data to transaction-local `twiggy.owner`.

| Group | Table (`Prisma` model) | Key Columns, Relationships & Safety Posture |
| --- | --- | --- |
| Catalogue (shared read-only) | `restaurants` (`Restaurant`), `dishes` (`Dish`) | Source string IDs (`id`); `dishes.restaurant_id → restaurants.id` (`onDelete: Restrict`). Indexed on `(city, is_open, cuisine)` and `(restaurant_id, veg_type, price)`. |
| Identity & Location | `users` (`User`), `user_profiles` (`UserProfile`), `addresses` (`Address`), `evaluation_tokens` (`EvaluationToken`) | `User.kind` separates `registered` (unique `supabaseId`) from `evaluation` principals. `evaluation_tokens` stores unique SHA-256 `digest` + `expiresAt` / `revokedAt` (no plaintext bearer tokens). |
| Cart | `carts` (`Cart`), `cart_items` (`CartItem`) | One cart per user (`user_id` unique); optional single `restaurant_id`, `version`, `explicit_budget`, `extra_allergens`, `extra_diet`. `cart_items` unique on `(cart_id, dish_id)`. |
| Checkout & Order Lifecycle | `order_previews` (`OrderPreview`), `orders` (`Order`), `order_items` (`OrderItem`), `order_events` (`OrderEvent`), `idempotency_records` (`IdempotencyRecord`) | `order_previews` stores unique SHA-256 `digest`, frozen `snapshot` JSON, `challenge`, `approved`, `consumed`, `invalidated`. `orders` links to `order_previews` via composite unique `(previewId, owner, cartId, version, total)` and enforces `unique(cartId, version)`. Stores frozen `restaurant`/`address` JSON, `stageSeconds` (`[15, 30, 30]`), `nextStatus`, `nextTransitionAt`. `order_events` enforces `PK(orderId, status)` and `unique(orderId, sequence)`. `idempotency_records` keys by `(owner, operation, keyHash)` and holds append-only `preferences.memory_reset` markers (`DEC-108`). |
| MCP Delegation | `mcp_delegations` (`McpDelegation`) | Short-lived, audience-scoped (`mcp:twiggy`) server-held credentials for registered cookie users; stores unique SHA-256 `digest`, `scope[]`, `expiresAt`, `revokedAt` (`DEC-090`, `DEC-092`). |
| Agent Conversations | `agent_conversations` (`AgentConversation`), `agent_messages` (`AgentMessage`) | Owner-scoped threads with `context` JSONB (digests/refs only — DB CHECK rejects plaintext `confirmationId` or token prefixes). `agent_messages` cascades on delete with `unique(conversationId, sequence)`. |

## Key Trade-offs

- **Cross-region hosting latency (`Render Oregon` ↔ `Supabase Frankfurt`):** Adds ~1.7–4s per DB-touching call (and contributes to intermittent chat SSE resets under upstream stalls). Accepted for initial free-tier deployment; planned next step is recreating the Render service in Frankfurt to co-locate with Supabase.
- **External MCP text interoperability (`DEC-113`):** `preview_order` appends `confirmationId` to `content[0].text` so external MCP clients like Claude.ai (which drop `structuredContent`) can chain `preview_order` → `place_order` after explicit consent. The internal web agent (`apps/server/src/agent/service.ts`) continues isolating `confirmationId` inside `ConfirmationVault` (`[HELD_SERVER_SIDE]`), never exposing it in logs, SSE events, or Gemini context.
- **Same-origin cookie proxy (`Next.js /api/*` rewrite):** Proxying browser `/api/*` requests from Vercel to Render via `API_ORIGIN` keeps `SameSite=Strict` auth cookies same-origin with zero CORS cookie weakening, at the cost of one extra proxy hop on API and SSE calls.
- **Deterministic confirmation gate & high-value approval (`DEC-086`, `DEC-087`, `DEC-094`):** Blocking autonomous `place_order`/`cancel_order` and requiring fresh password reauthentication on `/approve` above INR `2,000` trades single-turn conversational convenience for strict protection against prompt injection and accidental orders.
- **Accelerated ~1-minute simulated order lifecycle (`DEC-061`–`DEC-065`):** Fast stage timings (`15s` / `30s` / `30s` default) make live SSE progression easy to demo, at the cost of a narrow `ACCEPTED` → `PREPARING` window that can close before a two-turn external MCP chat completes cancellation.
- **Fail-fast retries & SSE keepalives (`DEC-112`):** Setting `maxRetries: 0` on Gemini calls avoids hidden backoff exhausting the 60s turn budget and maps `429`/`RESOURCE_EXHAUSTED` to `AI_RATE_LIMITED`, trading transparent retry of transient single-blip `5xx` errors for honest, fast error feedback.
- **Free-tier Render cold starts:** Idle free-tier sleep increases first-request latency; mitigated with an external `/health` keep-alive ping.
