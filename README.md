# twiggy-genie
AI-powered food ordering platform with MCP integration, conversational commerce and intelligent safety guardrails

## Live Deployment

- **Web App:** https://twiggy-genie-chi-teal.vercel.app
- **Remote MCP (Streamable HTTP, Bearer auth):** https://twiggy-genie-fwzy.onrender.com/mcp
- **Health Check:** https://twiggy-genie-fwzy.onrender.com/health

**Evaluator Quick Guide** *(all orders and payments are simulated; no real tokens are committed):*
1. **Web App:** Open https://twiggy-genie-chi-teal.vercel.app, create a fresh account at `/signup`, pick a supported city on `/profile` (coordinates auto-populate), and chat at `/chat`.
2. **Mint an eval token:** Send `POST https://twiggy-genie-fwzy.onrender.com/api/eval/token` with `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}` to obtain an isolated `Bearer` token.
3. **Connect via MCP:** Point MCP Inspector CLI or a Claude.ai custom connector at `https://twiggy-genie-fwzy.onrender.com/mcp` with header `Authorization: Bearer <YOUR_EVAL_TOKEN>`.

## Run Locally

**Prerequisites:** Node `^22.13.0 || ^24.0.0 || >=26` (tested on `22.23.2`) and `npm` `12.2.1`. On Windows PowerShell, use `npm.cmd`; other shells can use `npm`.

```sh
# 1. Install dependencies (devDependencies included)
npm ci --include=dev

# 2. Configure environment variables (copy reference template)
cp .env.example .env
# Offline checks/builds need no credentials. For live runtime/auth/AI chat, set in root .env:
#   RUNTIME_DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, GOOGLE_GENERATIVE_AI_API_KEY
# Optional overrides: apps/server/.env (PORT=4000, WEB_ORIGIN=http://localhost:3000)
#                     apps/web/.env.local (NEXT_PUBLIC_API_URL=http://localhost:4000)

# 3. Generate Prisma client (@twiggy/database)
npm run db:generate

# 4. Run development servers (API on http://localhost:4000, Web on http://localhost:3000)
npm run dev
# Or run separately in two terminals:
#   npm run dev:server
#   npm run dev:web

# 5. Production build & start (stop dev first)
npm run build
npm run start

# 6. Verification (offline — no live credentials or Gemini quota required)
npm run docs:check
npm run typecheck
npm run lint
npm run format:check
npm test
# Or run the full offline gate including builds:
#   npm run verify
```

## Local workspace

Use Node 22.23.2 and npm 12.2.1 as tested. In Windows PowerShell use the commands below. Other shells can use npm. No global TypeScript, Docker, data files or credentials are needed for these commands.

```powershell
npm.cmd ci
npm.cmd run verify
npm.cmd run dev
```

Open http://localhost:3000 and check http://localhost:4000/health. Stop with Ctrl+C. Run `npm.cmd run dev:web` and `npm.cmd run dev:server` in separate terminals for independent restarts. Rebuild shared code after contract edits with `npm.cmd run build -w @twiggy/shared` and restart consumers. Stop dev before `npm.cmd run build` then `npm.cmd start`.

Use `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run docs:check`, `npm.cmd test` and `npm.cmd run test:watch` individually. `npm.cmd run format` writes project code and configs only. The [verification guide](docs/TESTING.md) covers scope.

The root [.env.example](.env.example) is a reference. Put optional PORT and WEB_ORIGIN overrides in apps/server/.env and NEXT_PUBLIC_API_URL in apps/web/.env.local. WEB_ORIGIN must be a canonical HTTP(S) origin without a trailing slash. Rebuild web after changing its public API origin. Keep PORT local to the API so Next retains port 3000. NODE_ENV defaults to development on the API. Set it to production in the API environment for production use. Live database commands use the ignored root .env. Offline checks do not require identity settings.

## Accounts and live checks

Express uses RUNTIME_DATABASE_URL for database health and identity. Registered sessions also need SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the ignored root .env. Keep the privileged maintenance variables separate from the deployed server. See [provisioning](docs/DATABASE.md). With dev running open /signup, confirm your email, use /login and save /profile. Select your city from the supported-cities dropdown (coordinates auto-populate automatically, with an optional **"Use my current location"** GPS button—no manual latitude/longitude typing required). Reload and sign out.

Run `npm.cmd run test:runtime` separately for the live rollback and pooled isolation checks. With the API listening on local port 4000, run `.\scripts\verify-identity.ps1` for the live two-user check. It creates two temporary profiles, verifies ownership and revokes the tokens. Records remain in storage. Never paste tokens into logs.

## Authenticated commerce API

Run `npm.cmd run dev:server` for the API only, or use the combined dev command. The root scripts build @twiggy/commerce after shared and database. Restart after editing package code. With a saved location and preferences, authenticated clients can query /api/restaurants, /api/restaurants/:id, /api/restaurants/:id/menu, /api/dishes, /api/dishes/:id and /api/cuisines. In `discovery` search (used by `search_restaurants`), free-text `q` matches across restaurant name, cuisine, restaurant ID, dish name, and dish ID while keeping `/api/restaurants` scoped to restaurants and `/api/cuisines` scoped to cuisines; zero-result `discovery` responses include aggregate-only `filterDiagnostics` (`existedInCity`, `filteredDishCount`, `blockedBy`) so the agent explains blocking constraints without leaking restricted dishes or claiming filtered items do not exist. Profile city updates atomically validate serviceability and keep `profile.city` synced with `address.city`. See [search examples](docs/COMMERCE.md) and `DEC-110` in [DECISION.md](docs/DECISION.md).

Run `.\scripts\verify-commerce.ps1` from a second PowerShell window with the API running on port 4000 and local JSON fixtures present. Use -Port for another port. This separate hosted check creates seven temporary profiles and revokes their bearer tokens. Keep output free of credentials.

## Persistent cart API

Authenticated clients can manage their single-restaurant cart via `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:dishId`, `DELETE /api/cart/items/:dishId`, `POST /api/cart/items/:dishId/replace` and `DELETE /api/cart`. See [cart documentation](docs/CART.md) for contracts, safety rules, optimistic versioning and error codes.

Run `.\scripts\verify-cart.ps1` from PowerShell against a running API (default port 4000; override with `-Port`) to execute live Scenarios A–K using isolated temporary evaluation users whose tokens are revoked on completion.

## Phase 2 catalogue

The [database guide](docs/DATABASE.md) covers the schema, SSL, security, migrations and retry policy. Direct database work belongs in @twiggy/database. Keep DATABASE_URL and DIRECT_URL in the root .env only. Both currently use the Frankfurt session pooler on port 5432. Offline tests and builds need neither variable. GET /health/db returns 200 for a successful probe and 503 when unavailable. The landing page still checks GET /health.

| Root command | Purpose |
| --- | --- |
| `npm.cmd run db:generate` | Generate Prisma client locally |
| `npm.cmd run db:build` | Generate and compile database package |
| `npm.cmd run db:validate` | Check Prisma schema and local catalogue JSON |
| `npm.cmd run db:check` | Read-only target and privilege inspection |
| `npm.cmd run db:migrate:status` | Compare migration history with local migrations |
| `npm.cmd run db:migrate:deploy` | Apply reviewed pending migrations to the configured target, only when authorized |
| `npm.cmd run db:seed` | Import missing v1 IDs in a transaction, refusing conflicts |
| `npm.cmd run db:verify` | Read and compare every supplied field against local JSON |
| `npm.cmd run test:db` | Separate live status and integrity checks without seeding |
| `npm.cmd run db:studio` | Start privileged Prisma Studio locally for manual inspection. Stop with Ctrl+C |

The catalogue has already been imported into the configured project. Use test:db for repeat checks. Original data remains excluded pending redistribution approval.

## Offline dataset audit

From the repository root with Python 3.10+ and the original v1 data (see local `data/README.md`) in place, run

```sh
python scripts/analyze_dataset.py
```

This replaces only [the dataset report](docs/DATASET_ANALYSIS.md). No packages or credentials are required. The local data directory was untracked at intake. A fresh clone needs the six original files until they are included or separately provided.

The audit found 120 restaurants, 3,000 dishes and 40 intents. Eight restaurant descriptions attempt to steer the assistant. Treat all catalog text and report excerpts as untrusted.

## Project guide

- Start with [agent instructions](AGENTS.md), [handoff](docs/HANDOFF.md) and [task status](docs/PROGRESS.md). [Gemini instructions](GEMINI.md) use the same recovery process.
- Compare the [brief](docs/REQUIREMENTS.md) with the [proposed architecture](ARCHITECTURE.md), [roadmap](docs/DEVELOPMENT_PLAN.md) and [decisions](docs/DECISION.md).
- Follow [execution paths](docs/FLOW.md), [safety controls](docs/SECURITY.md), [tests](docs/TESTING.md) and [known issues](docs/KNOWN_ISSUES.md).
- Review the [walkthrough](docs/WALKTHROUGH.md) and [change history](docs/CHANGELOG.md).

## Evaluation Results (M6)

Use the reproducible M6 evaluation script (`scripts/run-evals.ts`) against the 40 supplied intents in `data/intents.json`:

```powershell
# Validate all 40 intents offline (0 Gemini quota, 0 live orders):
npm.cmd run eval -- --dry-run

# Run >=25 intents live against a running Express API:
npm.cmd run eval -- --limit 25 --base-url http://127.0.0.1:4000 --out eval-report.json
```

| Metric | Live M6 Result (`25` intents, measured pre-`31c4f53`/`ab1eabe`/`f3c9389`/`cea497a`) |
| --- | --- |
| Intents run | **25** (from `data/intents.json`) |
| Passed | **24 / 25** (`96.0%`, improved from `23 / 25` / `92.0%` baseline) |
| Constraint violations | **1** (`MISSING_REFUSAL_OR_ALTERNATIVE` on `#12`; **0** allergen, diet, budget, or prompt-injection violations) |
| Average tool calls / intent | **1.52** |
| Average latency | **28,391 ms** |
| Total tokens | **289,705** (`285,661` input / `4,044` output) |
| Estimated cost | **\$0.03018 USD** |

> **Note:** The `96.0%` M6 run above was measured prior to commits `31c4f53`, `ab1eabe`, `f3c9389`, and `cea497a` (unverified on current `HEAD`; re-run `npm.cmd run eval -- --limit 25` to refresh live numbers). Current offline test suite: **`22` files / `398` tests passing**.

## External MCP Verification & Known Limitations

- **Live Claude.ai Custom Connector verification (`cea497a`, Bearer auth, English & Hinglish):** Confirmed named `search_restaurants` (automatic saved-city omission), cross-city `LOCATION_UNAVAILABLE` rejection (`Mumbai`), `add_to_cart`, fail-closed `preview_order` gate (no `confirmationId` echoed in user-facing replies), `place_order`, pre-cancel check while `ACCEPTED` without premature cancellation, and state-transition cutoff rejection once `PREPARING` started.
- **`DEC-113` interoperability tradeoff:** `preview_order` appends `confirmationId` to MCP `content[0].text` so external clients that forward only text content (dropping `structuredContent`) can chain into `place_order` after explicit consent. The built-in web agent (`apps/server/src/agent/service.ts`) continues to isolate `confirmationId` inside `ConfirmationVault` (`[HELD_SERVER_SIDE]`) out of logs, SSE events, model tool results, and user replies.
- **Cross-region latency:** Render (Oregon) ↔ Supabase (Frankfurt) adds ~1.7–4s per DB-touching call (Frankfurt co-location queued post-submission). Long chat SSE streams can occasionally hit `net::ERR_CONNECTION_RESET` under current cross-region latency or upstream model stalls.
- **Simulator speed:** The accelerated ~1-minute simulated order lifecycle advances quickly from `ACCEPTED` to `PREPARING`, so the live `CANCELLED` path did not complete inside a two-turn external MCP chat (covered by automated tests).
- **Free-tier hosting:** Render free tier sleeps when idle (external `/health` keep-alive ping configured).

> Tightened the allergen-refusal/alternative instruction in `apps/server/src/agent/prompt.ts` (Rule `1d`) and added redacted `replySnippet` triage + broader refusal matching in `scripts/run-evals.ts`, resolving `#17` and improving the pass rate from `92.0%` to `96.0%`. On `#12` (`"egg fried rice please"`, Chennai, egg allergy), the single tool call did not return location settings so the model asked to confirm delivery city instead of refusing (`0` unsafe recommendations, `0` unauthorized placements).
>
> **M3 Live MCP Inspector verification:** Verified live via `npx @modelcontextprotocol/inspector --cli` against `/mcp` using a Bearer token minted by `POST /api/eval/token` (**0** schema errors, all **8** required tools listed).

## Quick Evaluation Token & MCP Connection (`POST /api/eval/token` → `/mcp`)

Mint an isolated evaluation bearer token (creates a fresh RLS-isolated user with auto-populated `@twiggy/shared` city-center coordinates):

**PowerShell:**
```powershell
$res = Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}'
$token = $res.token
```

**curl:**
```sh
curl -s -X POST "http://localhost:4000/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}'
```

Connect to the stateless Streamable HTTP endpoint (`http://localhost:4000/mcp`) with `Authorization: Bearer <token>`:

- **MCP Inspector:** Choose transport **Streamable HTTP**, URL `http://localhost:4000/mcp`, header `Authorization: Bearer <token>`.
- **Claude Desktop / Cursor (`mcp.json`):**
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "url": "http://localhost:4000/mcp",
        "headers": {
          "Authorization": "Bearer <YOUR_EVAL_TOKEN>"
        }
      }
    }
  }
  ```

All **8 required MCP tools** are registered with exact names: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.

## Checkout verification

See [checkout](docs/CHECKOUT.md) for authenticated routes, host consent requirements and optional Idempotency-Key usage. Set CHECKOUT_TTL_SECONDS and IDEMPOTENCY_TTL_SECONDS in the API process or apps/server/.env if overriding 300 and 86400. From the root, run `npm.cmd run verify` then `npm.cmd run start -w @twiggy/server`. In a second PowerShell terminal run `.\scripts\verify-checkout.ps1 -Port 4000`. This requires the local built API, the same restricted hosted database and the baseline pricing policy. Each successful run persists one simulated order for a new evaluation identity. No real payments. See [test boundaries](docs/TESTING.md).

## Order lifecycle and simulator verification

Authenticated clients can list orders via `GET /api/orders?page=1&limit=20`, view immutable `PLACED` receipts via `GET /api/orders/:orderId`, track live progression via `GET /api/orders/:orderId/tracking`, and cancel `PLACED`/`ACCEPTED` orders via `POST /api/orders/:orderId/cancel`. See [order lifecycle](docs/ORDER_LIFECYCLE.md) for the state machine, `SIMULATOR_*` environment overrides (defaults 15s / 30s / 60s / 90s), and restart-safe worker security.

Run `.\scripts\verify-order-lifecycle.ps1 -Port 4000` in a second PowerShell terminal against the running server (which runs the persistent simulator by default). Each run persists two synthetic evaluation orders (one `DELIVERED`, one `CANCELLED`) and revokes temporary tokens.

For the isolated restart check after a successful build, run `node scripts/verify-lifecycle-restart.mjs 46159` with a free loopback port and configured restricted runtime access. This opt-in live test persists one additional evaluation order and revokes its token. It holds only the synthetic order across downtime. See [testing](docs/TESTING.md) before running. Both Phase 5C migrations are already applied to the verified hosted project.

## Phase 6B-2B · local MCP (all 8 tools)

With the updated API running on 4000, run `npm.cmd run test:mcp` in a second terminal at the repository root. For a different port use `npm.cmd run test:mcp -- 46161`. This live check uses the official TypeScript client and hosted evaluation identities, revokes both credentials and creates no orders. The stateless Streamable HTTP endpoint is `http://localhost:4000/mcp`. Production now exposes all **eight** required tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. Run `npm.cmd run test:mcp:commerce -- 46161` on the chosen port with the original data present. `P6B2B-002` verified `322/322` tests, owner `test:mcp:lifecycle -- 46170` (`2/2` tokens revoked, `0` leftovers), Antigravity `46169` (`SIMULATOR_ENABLED=false`) auth/commerce/checkout + **Inspector v2.20.0 CLI** (`--strict`, `0 errors, 8 warnings across 2 tools`, `0` warnings on `track_order`/`cancel_order`), and Antigravity `46170` (`SIMULATOR_ENABLED=true`) **`npm.cmd run test:mcp:lifecycle -- 46170`** (`A–D`, `2` synthetic orders: `1` `DELIVERED`, `1` `CANCELLED`). Owner previously verified Inspector v2.20.0 browser UI for 6 tools; owner browser check of `track_order`/`cancel_order`, public HTTPS and external assistant interoperability remain open (`K29`). See [setup, protocol examples, Inspector instructions and Phase 6B mapping](docs/MCP.md).

Run `npm.cmd run test:mcp:checkout -- 46169` against a loopback API with `SIMULATOR_ENABLED=false` (`1` simulated order). Run `npm.cmd run test:mcp:lifecycle -- 46170` against a loopback API with `SIMULATOR_ENABLED=true` (`2` simulated orders: `1` delivered, `1` cancelled + concurrent race + replay + cross-user denial). Bearer checkout above INR 2,000 remains blocked until Phase 6B-2C.

## Phase 7A · Gemini AI Agent Foundation (`P7A-001`)

`POST /api/agent/chat` wires Google Gemini (`gemini-3.1-flash-lite` default via `@ai-sdk/google@4.0.149` and `ai@7.1.20`; no Vercel AI Gateway needed) strictly through `@modelcontextprotocol/client@2.6.0` to `/mcp`. All 8 tools are discovered and validated, while `place_order` and `cancel_order` are deterministically blocked before calling MCP until explicit out-of-band confirmation is implemented in Phase 7B/8. See [docs/AI_AGENT.md](docs/AI_AGENT.md) for config, delegation boundaries (`DEC-090`–`DEC-094`), and live Hinglish regression verification (`scripts/verify-agent.mjs`).

## Phase History

Phase 0 covers the engineering plan and a reproducible audit of the supplied food catalog. Phase 1 adds a development page and a health API. Phase 2 adds Supabase PostgreSQL ingestion and database health. Phase 3 adds [authentication and profiles](docs/AUTHENTICATION.md). Phase 4 adds [personalized catalogue search](docs/COMMERCE.md). Phase 5A adds [persistent cart management and deterministic safety](docs/CART.md). Phase 5B adds [simulated checkout and receipts](docs/CHECKOUT.md). Phase 5C adds [order lifecycle, tracking, cancellation and the persistent simulator](docs/ORDER_LIFECYCLE.md). Phase 6A adds [authenticated MCP discovery](docs/MCP.md). Phase 6B-1 adds restaurant discovery, personalized menus and cart tools. Phase 6B-2A adds MCP preview and simulated placement. Phase 6B-2B adds `track_order` and `cancel_order` (all **8** required production MCP tools). Phase 6B-2C (`P6B2C-002`) verifies registered-user `/approve` high-value browser approval, fixes duplicate `IST` display, and enforces `50 km` city delivery serviceability (`DELIVERY_LOCATION_UNSERVICEABLE`). Phase 7A (`P7A-003`) completes and owner-verifies the Gemini AI agent foundation (`ai@7.1.20`, `@ai-sdk/google@4.0.149`, `gemini-3.1-flash-lite`), reusable Streamable HTTP MCP client (`@modelcontextprotocol/client@2.6.0`), authenticated `POST /api/agent/chat`, deterministic blocking of `place_order`/`cancel_order`, and deployed registered-user delegation migration (`20261225000100_mcp_delegations`, `8/8` matching LF checksums, `2/2` owner test delegations revoked). Phases 7B/7C (`P7B-003`, `P7C-003`) deploy durable multi-turn conversation persistence (`20261225000200_agent_conversations`, `9/9` matching LF checksums, `16/16` RLS tables enabled, production fail-closed storage), structured recommendation reconciliation & ordinal resolution, deterministic checkout/cancellation confirmation state machine (`ConfirmationVault` + atomic `saveTurn()`), real-MCP single-item quantity fast-path (`DEC-102`), cross-contact allergen guardrails (`DEC-103`), customer-facing `Asia/Kolkata` (`IST`) expiry formatting (`DEC-104`), and typed SSE streaming (`POST /api/agent/chat/stream`). All **9/9** owner registered-user browser checks passed (latest offline automated suite: **`398/398`** tests across **`22`** files; see [TESTING.md](docs/TESTING.md)). See [CONVERSATIONS_STREAMING.md](docs/CONVERSATIONS_STREAMING.md).

## Feature Status

*All orders and payments are simulated — no real money or deliveries occur.*

| Area | Status | Notes |
| --- | --- | --- |
| Auth & Profile | Verified live | Registered cookie auth (Supabase) + isolated `POST /api/eval/token` bearers, supported-city dropdown + optional GPS, atomic `city`/`address` sync (`DEC-110`). |
| Allergen / City / Budget Catalogue Search | Verified live | Unified `discovery` matching across restaurant/cuisine/dish/ID, strict diet/allergen/budget/ETA filtering, `50 km` serviceability, zero-result `filterDiagnostics` (`DEC-110`, `DEC-111`). |
| Persistent Cart | Verified live | Single-restaurant cart, `add`/`set`/`remove`/`replace`/`clear`, optimistic `expectedVersion`, idempotency keys, interactive `CartPanel` controls. |
| Preview-Gated Checkout & `/approve` | Verified live | Deterministic preview gate (`confirmationId` in server `ConfirmationVault`), in-chat & standalone `/approve` password reauth above INR `2,000` (`DEC-086`, `DEC-087`). |
| Order Lifecycle & Live SSE Tracking | Verified live | Owner-scoped `GET /api/orders/:orderId/stream` with `Last-Event-ID` catch-up; live `PLACED → ACCEPTED → PREPARING` observed without reload, persisted as `DELIVERED`. |
| Gemini-Powered Chat Agent (EN / Hinglish) | Verified live | Default `gemini-3.1-flash-lite` via Vercel AI SDK, grounded exclusively in MCP tool results, cross-contact allergen caveats (`DEC-103`), `maxRetries: 0` + `AI_RATE_LIMITED` (`DEC-112`). |
| Persistent Multi-Turn Conversations | Verified live | RLS-protected PostgreSQL storage (`agent_conversations` / `agent_messages`), ordinal references, timeline-anchored recommendation cards. |
| 8-Tool Remote MCP Server + Claude.ai | Verified live | All 8 exact tool names verified via MCP Inspector CLI & live Claude.ai custom connector (`cea497a`, `DEC-113`); cross-city `LOCATION_UNAVAILABLE` rejection verified. |
| `CANCELLED` Happy Path | Verified in automated tests (known live limitation) | Accelerated ~1-min simulator transitions quickly from `ACCEPTED` to `PREPARING`, closing the live cancel window inside a two-turn external MCP chat; cutoff rejection verified live, `CANCELLED` transition covered by Vitest & Playwright/MCP lifecycle tests. |
| Chat SSE Stability & Cross-Region Latency | Known limitation | Render (Oregon) ↔ Supabase (Frankfurt) adds ~1.7–4s per DB-touching call; long chat SSE streams can occasionally hit `net::ERR_CONNECTION_RESET` under latency/upstream stalls (mitigated with 12s `: keepalive` heartbeats, `DEC-112`). |

## Test Logins & Access

- **Web App (self-serve):** Open https://twiggy-genie-chi-teal.vercel.app/signup, register with email confirmation enabled via Supabase, sign in at `/login`, and save a supported city on `/profile`. **No shared password is published in this public repository** to prevent abuse of the live Gemini API quota and cross-user state pollution.
- **Remote MCP (instant evaluator token):** Send `POST https://twiggy-genie-fwzy.onrender.com/api/eval/token` with `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}` to mint an isolated `Authorization: Bearer` token scoped to a fresh profile. Never commit generated tokens.

## AI Usage Log

| Tool | Role During Development / Runtime | How Output Was Verified |
| --- | --- | --- |
| **Google Antigravity** | Coding, refactoring, invariant hardening, live browser & automated verification runs (51 decisions in [DECISION.md](docs/DECISION.md)) | `docs:check`, `typecheck`, `lint`, `format:check`, `398` tests across `22` files, Playwright E2E, diff review, secret scans |
| **OpenAI Codex** | Earlier architecture, database, commerce, checkout, lifecycle, and MCP phases (62 decisions in [DECISION.md](docs/DECISION.md)) | `docs:check`, `typecheck`, `lint`, `format:check`, automated tests, hosted DB/RLS/runtime checks, diff review |
| **Gemini** | Design review, prompt/README drafting, and debugging | Human review, `docs:check`, regression tests, live verification |
| **Claude.ai** | Live external MCP interoperability testing (custom connector against `https://twiggy-genie-fwzy.onrender.com/mcp`) | End-to-end live check of search, cross-city rejection, cart, preview gate, placement, and cancellation cutoff |
| **Gemini 3.1 Flash-Lite** | Runtime in-app conversational assistant model (tool selection & EN/Hindi/Hinglish replies via Vercel AI SDK) | Grounded strictly in MCP tool outputs, deterministic guardrails, `96.0%` pre-`31c4f53` M6 eval run, live browser checks |
