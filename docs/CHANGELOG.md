# Change history

## P0-001 · 2026-12-23 · Codex

Created a dependency-free offline audit and shared engineering records. No ordering features, installed packages, migrations or deployment changes.

| Action | Files |
| --- | --- |
| Created at root | [AGENTS.md](../AGENTS.md), [GEMINI.md](../GEMINI.md), [ARCHITECTURE.md](../ARCHITECTURE.md) |
| Created for analysis | [scripts/analyze_dataset.py](../scripts/analyze_dataset.py), [DATASET_ANALYSIS.md](DATASET_ANALYSIS.md) |
| Created under docs for coordination | [REQUIREMENTS.md](REQUIREMENTS.md), [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md), [DECISION.md](DECISION.md), [FLOW.md](FLOW.md), [PROGRESS.md](PROGRESS.md), [HANDOFF.md](HANDOFF.md), [CHANGELOG.md](CHANGELOG.md), [KNOWN_ISSUES.md](KNOWN_ISSUES.md) |
| Created under docs for review | [EVALUATION.md](EVALUATION.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [WALKTHROUGH.md](WALKTHROUGH.md) |
| Extended | [README.md](../README.md), preserving the initial summary |

All six existing data files and the original ignore rules remain unchanged.

## P1-001

Recovered Phase 0 and selected Supabase and private workspace dependencies.

Added root package.json, package-lock.json, tsconfig.base.json, tsconfig.json, eslint.config.mjs, .prettierrc, .prettierignore and .env.example. Added web, server and shared package manifests, configs and source, scripts/check-docs.mjs and tests/foundation.test.ts. Extended .gitignore without changing the supplied data.

Updated README.md, ARCHITECTURE.md, DEVELOPMENT_PLAN, PROGRESS, HANDOFF, DECISION, FLOW, KNOWN_ISSUES, TESTING, SECURITY and WALKTHROUGH. EVALUATION uses a local fixture path so documentation can be checked without redistributing data. Requirements, analyzer and generated audit unchanged.

Next dev generated workspace-local apps/web/AGENTS.md. Ignored this generated file separately from the canonical root instructions.

## P1-002 · 2026-12-23 · Codex

Prepared the Phase 0 and Phase 1 Git checkpoint. Repeated local verification, reviewed project files and updated the handoff, progress and CI status. No application behavior or dataset changes.

## P2-001 / 2026-12-23 / Codex

Recovered P1-002 and selected the database workspace dependencies.

Added Prisma schema, strict validation, read-only inspection and reviewed catalogue migration.

Created packages/database with package.json, tsconfig.json, prisma.config.ts, public supabase-ca.crt, Prisma schema, migration lock and 20261223000100_catalogue SQL. Added src/admin.ts, catalogue.ts, client.ts, env.ts, index.ts, inspect.ts, migrate.ts, seed.ts, validate-dataset.ts and verify-database.ts, plus tests/database.test.ts and docs/DATABASE.md.

Updated root workspace commands, lockfile, TS config, lint and formatter exclusions, environment example, Git ignore rules, API dependency, app factory, shutdown and documentation validator. Updated README, architecture, plan, decisions, flow, progress, handoff, issues, tests, security and walkthrough. No changes to web, shared contracts, supplied data or the evaluation contract.

## P2-002 / 2026-12-23 / Codex

Prepared the Phase 2 Git checkpoint. Removed the offline URL literal, documented the optional shell setting and verified public CA material. Kept the Prisma schema and migration sources under version control while excluding generated files and local data.

## P3-001 · 2026-12-23 · Phase 3 accepted

Recovered P2-002. Inspected privileges and Auth settings read-only.

Created user, profile, address and token models and a separate restricted login. Split runtime and maintenance clients.

Installed the three pinned API dependencies and added shared validation, server Auth, evaluation minting, profile storage and browser pages. Added a runtime integration check, a two-user PowerShell smoke test, 52 offline tests, the [authentication guide](AUTHENTICATION.md) and updated project records. See [evidence](TESTING.md). The owner confirmed profile persistence across reload and return login, tab session persistence, logout redirect and post-logout access denial. No catalogue import. Live expiry remains untested.

## P4-001 · 2026-12-24 · Phase 4 verified

Recovered P3-001. Added restricted catalogue read migration and private commerce workspace.

Added six authenticated catalogue routes, shared request and response schemas, the Prisma reader, eligibility, Haversine ETA and pricing helpers. Updated root build order, runtime test, documentation checker and project guides. Added 60 tests, the PowerShell comparison and [commerce guide](COMMERCE.md). The only live deployment was a scoped SELECT migration. Seven synthetic test identities remain with revoked tokens. No cart or ordering work.

Recorded owner live Bengaluru sample verification and added tests/sample-intent.test.ts to check the complete response from the original dataset. Production logic unchanged.

## P4-002 · 2026-12-24 · Git checkpoint

Verified the Phase 4 commerce workspace, contracts, six routes, scoped read migration and sample regression. Recorded authentication coverage limits and separate manual and automated evidence. No further runtime changes or database deployment.

## P5A-001 · 2026-12-24 · Antigravity · Phase 5A verified

Recovered P4-002 (commit `8ebbef6`). Added `carts` and `cart_items` models and deployed additive RLS migration `20261224000200_carts`. Added shared Zod cart contracts, transport-independent `@twiggy/commerce` cart module (`validation.ts`, `pricing.ts`, `repository.ts`, `service.ts`, `index.ts`), Express `/api/cart` routes (`apps/server/src/cart.ts`), `DELETE` CORS support, 26 new unit/HTTP/concurrency tests in `tests/cart.test.ts`, extended `scripts/verify-runtime.mjs`, created `scripts/verify-cart.ps1` and [CART.md](CART.md). No new npm dependencies, no catalogue edits and no order tables.

## P5A-002 · 2026-12-24 · Antigravity · Git checkpoint

Completed final review, verified the hosted `20261224000200_carts` checksum match (`94f3c82ea141c0ec5061898253dd6b075b4a9d94271f9e37b9e9105229e3fe5b`), documented owner-performed manual cart verification separately from automated/agent tests, clarified `checkoutEligible` as preview-only (`DEC-046`) and recorded the Phase 5B boundary requirements. Committed and pushed to `main`. No Phase 5B code, migrations or seeds added.

## P5B-001 · 2026-12-24 · Codex

Extended Antigravity's P5A-002 cart with ordered profile and cart locks, full proposed-line checks and optional durable retries. Added [checkout](CHECKOUT.md), expiring previews, high-value challenge and reauthentication, atomic simulated placement, initial events and immutable receipts. Added one restricted migration, shared schemas, tests, runtime and live verification scripts. No new dependencies, payments or lifecycle routes. See [verification](TESTING.md).

## P5B-002 · 2026-12-24 · Codex

Recorded the owner's manual checkout experience separately from automated and hosted verification. Reviewed confirmation binding, high-value refusal, atomicity, RLS and durable replay. Documented K21 scope and remaining unkeyed behavior. Added a beginner [walkthrough](WALKTHROUGH.md), Phase 5C recovery notes and the Phase 6 external approval design requirement in DEC-053. Preserved Antigravity's cart history and the P5B-001 evidence. No application or migration behavior changed during finalization.

## P5C-001 · 2026-12-24 · Google Antigravity

Recovered `P5B-002` (`59cd9da243a6531186858f8965122a5e386f7b20`). Deployed additive migration `20261224000400_order_lifecycle` (checksum `b5ab6093671d4c88c9906b8145bce08c7e048f396acb212f2087369740e6df7a`). Added `packages/shared/src/lifecycle.ts`, `packages/commerce/src/lifecycle/{state-machine,simulator,service,index}.ts`, `GET /api/orders`, `GET /api/orders/:orderId/tracking`, `POST /api/orders/:orderId/cancel`, background simulator startup/shutdown in `apps/server/src/index.ts`, hardened `SECURITY DEFINER` worker `twiggy.advance_due_orders(...)`, `enforce_order_update()` trigger, immutable `receipt()` fix (`status: "PLACED"`), extended `scripts/runtime-checkout.mjs`, `tests/order-lifecycle.test.ts` (10 tests), `scripts/verify-order-lifecycle.ps1` and [ORDER_LIFECYCLE.md](ORDER_LIFECYCLE.md). Zero new npm dependencies; all 3 legacy Phase 5B orders and 3,120 catalogue rows untouched.

## P5C-001 independent review · 2026-12-24 · OpenAI Codex

Reviewed the uncommitted Google Antigravity (Gemini Helium, Extra High) implementation. Applied one owner-approved corrective migration for trusted scheduling, sealed purchase lines and matching state/event history. Preserved all six prior migration checksums and existing receipts. Pinned SQL checkouts to LF to keep byte comparisons reproducible on Windows. Added consistent tracking reads, lifecycle UUID normalization, reliable listening and shutdown handling, sanitized diagnostics, safer verification cleanup, IST display formatting and an isolated live restart harness.

Recorded the owner's 246-test and PowerShell results separately. Codex verified 254 tests, builds, hosted permissions, catalogue parity, an isolated restart and a separate 14-scenario live run. See [testing](TESTING.md) and DEC-061 through DEC-065. K26 resolved for the synthetic order. K27 remains open. No publication or new dependencies.

## P5C-002 · 2026-12-24 · Google Antigravity (Gemini Helium, Extra High)

Completed independent completeness audit and interruption recovery review of Phase 5C (covering original Antigravity implementation and Codex corrective review). Found zero truncated files, zero unfinished work, zero critical/high/medium defects, `7/7` matching LF migration checksums, exact `31` application + `3` Prisma `timestamptz` columns (`UTC`), and zero order/event anomalies in Supabase. Added the Phase 5C requirement traceability matrix in [ORDER_LIFECYCLE.md](ORDER_LIFECYCLE.md), re-verified `db:validate`, `db:migrate:status`, `db:verify`, `verify` (`254` tests, builds, lint, format, typecheck, `23` docs/`65` decisions), and `test:runtime` (noting one transient failure followed by passing diagnostic and official reruns), performed secret/artifact scanning, and prepared the Phase 5C Git checkpoint on `main`. No production code, migrations or seeds modified during finalization; `K27` remains open.

## P6A-001 · 2026-12-24 · OpenAI Codex

Added the [MCP server foundation](MCP.md) to the existing Express listener using official TypeScript SDK v2 packages. Implemented evaluation-only authentication, independent request context, transport limits, SDK negotiation, empty typed registration infrastructure, official client integration and a two-owner live check. Added 20 tests, updated the documentation validator and recorded DEC-066 through DEC-070. No commerce tools, hosted schema changes, deployment or Git publication.

## P6A-002 · 2026-12-24 · Google Antigravity (Gemini Helium, Extra High)

Completed independent engineering, security, protocol compatibility, performance and Phase 6B readiness audit of Codex's Phase 6A foundation. Confirmed latest official SDK v2 packages, 11-package lockfile delta, zero code defects, zero security regressions, `274` passing tests, DB status/parity/runtime checks, live `test:mcp -- 46162` SDK v2 verification, and interim `@modelcontextprotocol/inspector@1.0.9 --cli` verification (`unauth` exit `1` `-32000 Unauthorized`, `auth` exit `0` empty tools; `2.20.0` UI/CLI still needs Node `>=22.23.4`). Recorded owner's `test:mcp -- 46161` and `274`-test results separately (no owner Inspector check claimed). Identified `store.evaluation` 6 sequential PostgreSQL round trips as the measured latency baseline (`DEC-071`; no caching added). No production code, migrations or seeds modified during finalization.

## P6B1-001 · 2026-12-24 · OpenAI Codex

- Registered search_restaurants, get_menu, add_to_cart and view_cart on the authenticated SDK endpoint. Added single-pass example selection and two optional effective-restriction fields on cart snapshots.
- Added official-client regressions, shared fixture calculation, live commerce verification and Inspector-compatible error details. No new dependency, migration, seed, frontend change or order tool.
- New files and source edits are listed in [flow](FLOW.md#p6b1-001-session--openai-codex--2026-12-24). Updated README, ARCHITECTURE and docs/{CART,CHANGELOG,COMMERCE,DECISION,DEVELOPMENT_PLAN,EVALUATION,FLOW,HANDOFF,KNOWN_ISSUES,MCP,PROGRESS,SECURITY,TESTING,WALKTHROUGH}.md. Decisions DEC-072 to DEC-075.

## P6B1-002 · 2026-12-24 · Google Antigravity (Gemini Helium, Extra High)

Completed independent engineering, security, completeness, interoperability, performance and Inspector v2 migration audit of Codex's Phase 6B-1 implementation. Zero production defects, schema edits or dependency additions required. Confirmed exact four production MCP tools, `catalogueLabel` `0` false drops across `120` restaurants / `3,000` dishes, legacy replay compatibility for optional `effectiveDiet`/`excludedAllergens`, `DEC-046` preview-only boundary, `293/293` passing tests, DB status/parity/runtime checks, live `46165` SDK + REST suites, and **Inspector v2.20.0 CLI** (`--strict` exit `0`, 10 checks, logout `204`) on isolated SHA-256-verified Node `v22.24.0` (global Node `v22.23.2` untouched). Recorded owner's `46164` runs, `16.805s` baseline and Inspector v1.0.9 browser UI (12 scenarios) separately, plus `DEC-076` Phase 6D optimization targets. Inspector v2.20.0 browser UI remains open under `K29`.

## P6B2A-001 · 2026-12-24 · OpenAI Codex

- Added apps/server/src/mcp/checkout.ts, scripts/verify-mcp-checkout.mjs and tests/mcp-checkout.test.ts.
- Updated apps/server/src/app.ts and apps/server/src/mcp/{server,tools,schemas,results}.ts to register preview_order and place_order, share checkout, validate strict inputs and project public output and errors. Updated tests/mcp.test.ts, scripts/verify-mcp.mjs and package.json for six tools and live A–I.
- Updated README.md, ARCHITECTURE.md and docs/{AUTHENTICATION,CART,CHANGELOG,CHECKOUT,DECISION,DEVELOPMENT_PLAN,FLOW,HANDOFF,KNOWN_ISSUES,MCP,ORDER_LIFECYCLE,PROGRESS,SECURITY,TESTING,WALKTHROUGH}.md. [Matrix](MCP.md#phase-6b-2a-requirement-traceability), [verification](TESTING.md#checkout-powershell), DEC-077 through DEC-080.
- Verification finalized on 2026-12-25 with 314 tests across 12 files. Three synthetic purchases across independent SDK, REST and Inspector CLI runs. Existing shared checkout, migrations, datasets, dependencies, global Node and frontend unchanged. Tracking and cancellation adapters and external high-value approval remain pending.

## P6B2A-002 · 2026-12-25 · Google Antigravity (Gemini Helium, Extra High)

Completed independent engineering, checkout security, interoperability and completeness audit of Codex's Phase 6B-2A implementation (`P6B2A-001`). Verified zero critical/high/medium defects; preserved `DEC-046`, `DEC-053`, `DEC-070`, and `DEC-076`–`DEC-080`. Updated `apps/server/src/mcp/tools.ts` (`cartResult`) so empty carts display `"Cart is empty"`, non-empty null-ETA carts display `"ETA unavailable"`, and null item subtotals display `"price unavailable"` while keeping `etaMinutes: null` in `structuredContent` (`DEC-081`). Added regression test in `tests/mcp-commerce.test.ts` (`314` → `315` tests). Re-verified `npm.cmd run verify` (`315/315` tests, full builds), `db:migrate:status`, `db:verify`, `test:runtime`, live `46168` SDK/REST/Inspector v2.20.0 CLI (`--strict` `0 errors, 8 warnings across 2 tools`, `21/21` tokens revoked, `1` synthetic INR `272` purchase, `7/7` matching LF migration checksums). Recorded owner's `46167` SDK results, timings and **Inspector v2.20.0 browser UI** Scenarios A–J separately (`K29` updated; manual revocation not claimed without confirmation). Zero schema, migration, dependency, dataset, frontend or global Node changes.

## P6B2B-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `apps/server/src/mcp/lifecycle.ts` (`lifecycleTools`, `track_order`, `cancel_order`), `scripts/verify-mcp-lifecycle.mjs` (Scenarios A–D end-to-end 8-tool verifier), and `tests/mcp-lifecycle.test.ts` (`7` comprehensive SDK HTTP lifecycle/race/security suites).
- Updated `apps/server/src/app.ts` (shares one `createOrderLifecycleService()` instance across REST and MCP), `apps/server/src/mcp/{tools,schemas,results}.ts` (registers exact 8 tools, strict UUID/reason/idempotency schemas, optional omitted unset fields with `0` new nullable Inspector warnings, fixed messages for all 8 lifecycle error codes), `tests/mcp.test.ts`, `scripts/verify-mcp.mjs`, and `package.json` (`test:mcp:lifecycle`).
- Updated `README.md`, `ARCHITECTURE.md`, and docs (`CHANGELOG`, `DECISION`, `DEVELOPMENT_PLAN`, `FLOW`, `HANDOFF`, `KNOWN_ISSUES`, `MCP`, `ORDER_LIFECYCLE`, `PROGRESS`, `SECURITY`, `TESTING`, `WALKTHROUGH`). Added `DEC-082`–`DEC-085`.
- Verified `322/322` automated tests across 13 files, `db:migrate:status`, `db:verify`, `test:runtime`, live `46169` (`test:mcp`, `test:mcp:commerce`, `test:mcp:checkout`, Inspector v2.20.0 CLI `--strict` `0 errors, 8 warnings across 2 tools` + live tracking/cancel/cross-user/repeat checks), live `46170` (`test:mcp:lifecycle` A–D), and hosted audit (`7/7` checksums, `duplicateEvents: 0`, `10/10` tokens revoked, `4` synthetic INR `272` orders). Zero new dependencies, schema edits, migrations, seeds, frontend changes, commits or pushes.

## P6B2B-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

Finalized Phase 6B-2B Git checkpoint on `main`. Confirmed zero code defects across all 24 Phase 6B-2B files; zero production edits needed since `P6B2B-001`. Recorded owner's completed `test:mcp:lifecycle -- 46170` verification and timings separately (no owner Inspector browser check for `track_order`/`cancel_order` claimed). Read-only hosted DB audit confirmed `2/2` owner tokens revoked and exactly `2` new orders (`1` `DELIVERED`, `1` `CANCELLED`) with `0` leftovers from earlier interrupted terminal attempts (`7` pre-existing unrevoked tokens untouched; `26` total orders, `duplicateEvents: 0`, `7/7` matching checksums). Re-verified `npm.cmd run verify` (`322/322`), `db:migrate:status`, `db:verify`, `test:runtime`, and secret/artifact scan. Published checkpoint `P6B2B-002` to `origin/main`.

## P6B2C-001 · 2026-12-25 · Google Antigravity (Gemini Helium, Extra High)

- Added `apps/web/src/app/(account)/approve/page.tsx` (minimal accessible browser approval screen, zero query/URL secrets, deliberate Approve with fresh reauth & Reject preserving cart, handles loading/auth/empty/expired/invalidated/approved/rejected/error states) and `tests/high-value-approval.test.ts` (`8` new test suites covering exact INR `1999`/`2000`/`2001`/`2176` boundaries, full registered approval lifecycle, reject without cart mutation, expiry, cart/address/profile/price invalidation, CSRF/origin/subject/logout checks, concurrent approvals/placements, forged flags, evaluation bearer refusal).
- Extended `packages/shared/src/checkout.ts` (`browserApprovalProofInput`, `browserApprovalInput`, `rejectApprovalInput`, `pendingApprovalResponseSchema`, `browserApprovalResponseSchema`, `rejectApprovalResponseSchema`), `packages/commerce/src/checkout/service.ts` (`pendingApproval`, `approvePending`, `rejectPending`), `apps/server/src/orders.ts` (`GET /api/orders/approvals/pending`, `POST /api/orders/approvals/approve`, `POST /api/orders/approvals/reject` with shared `10/min` rate limiter, cookie + exact `WEB_ORIGIN` CSRF defense, zero bearer fallback), `apps/server/src/mcp/{results,checkout}.ts` (actionable `/approve` refusal text), `apps/web/src/app/(account)/profile/page.tsx` (`Approvals` link), and `tests/checkout-fixture.ts` (`orderPreview.findFirst`).
- Added `DEC-086` and `DEC-087`. Zero new dependencies, schema edits, migrations, seeds, commits or pushes. Evaluation bearer-only MCP clients remain fail-closed above INR `2,000`.

## P6B2C-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Recorded owner's genuine registered-user browser verification (`17` scenarios including `GET /api/cart`, `POST /api/cart/items` `D2114` × 8 = INR `2,176`, reject preserving cart, fresh password reauth & approval, `POST /api/orders` `200 PLACED`, auto-clear, replay rejection, empty `/approve` on refresh). Updated `K22` (narrowly: `GET` + `POST ADD` only) and `K23`.
- Fixed duplicate `"IST IST"` display and removed raw UTC expiry string from `apps/web/src/app/(account)/approve/page.tsx` (`DEC-088`).
- Added `packages/shared/src/location.ts` (shared `cityCentres` reused by `auth/tokens.ts`, `DEFAULT_CITY_SERVICE_RADIUS_KM = 50`, `isValidCoordinates`, `haversineDistanceKm`, `isServiceableCityLocation`), `readServiceRadiusKm()` in `packages/commerce/src/policy.ts` (`MAX_SERVICE_RADIUS_KM` `1..200`), and `DELIVERY_LOCATION_UNSERVICEABLE` (`422`) enforcement across `PATCH /api/profile`, `catalogue()`, cart mutations/pricing (preserving `remove`/`clear` and profile recovery), checkout `preview`/`place`, and `apps/server/src/mcp/results.ts` (`DEC-089`). Updated 3 unit test fixtures with realistic in-city coordinates.
- Added `tests/serviceability-time.test.ts` (`4` suites; **`334/334`** tests across 15 files). Documented Phase 7A server-side registered-user MCP delegation architecture (`DEC-090`). Zero new dependencies, schema edits, migrations or seeds. Published `P6B2C-002` to `origin/main`.

## P7A-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Installed pinned server dependencies (`apps/server/package.json` + root `package-lock.json`, `0` audit vulnerabilities): `ai@7.1.20`, `@ai-sdk/google@4.0.149`, `@modelcontextprotocol/client@2.6.0` (`DEC-091`). Zero Vercel AI Gateway dependency.
- Prepared additive local migration `packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql` and `model McpDelegation` in `packages/database/prisma/schema.prisma` (**NOT deployed** to hosted Supabase pending owner authorization; `client.ts` RLS count remains `=11`) (`DEC-092`).
- Added `packages/shared/src/agent.ts` (re-exported from `index.ts`), `apps/server/src/auth/delegation.ts`, `apps/server/src/agent/{config,guardrails,mcp-client,prompt,service,routes}.ts`, `scripts/verify-agent.mjs`, `tests/agent.test.ts` (`11` suites), and `docs/AI_AGENT.md` (`DEC-093`, `DEC-094`).
- Updated `apps/server/src/{app,index,runtime,auth/routes,mcp/http}.ts`, `.env.example`, `scripts/check-docs.mjs`, `README.md`, `ARCHITECTURE.md`, and docs (`AUTHENTICATION`, `CHANGELOG`, `DATABASE`, `DECISION`, `DEVELOPMENT_PLAN`, `FLOW`, `HANDOFF`, `KNOWN_ISSUES`, `MCP`, `PROGRESS`, `SECURITY`, `TESTING`, `WALKTHROUGH`).
- Verified live Gemini-to-MCP Hinglish regression (`D0618`, `D1815`, `D2114`, `D2421`, `0` orders, token revoked `HTTP 204`) and unauthorized `place_order` refusal on `127.0.0.1:46172`. No commits, pushes, seeds, deployments, or frontend redesigns.

## P7A-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Hardened and deployed owner-authorized additive migration `packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql` (strict `scope = ARRAY['mcp:tools']`, DB-level `users.kind = 'registered' AND active = true` in `issue_delegation`, ownership/digest in both `USING` and `WITH CHECK` of `revoke_delegation`; SHA-256 `45f0adeaab8363af421b6106d8a161718c8b7295dc826ef5d6dae8a8e5f7a07f`, `8/8` matching LF checksums).
- Updated `packages/database/src/client.ts` (`relrowsecurity` check `11 → 12`), `scripts/verify-runtime.mjs` (column grants, CHECK constraints, evaluation-user refusal, cross-user isolation, digest lookup, single-use revocation, pooled `twiggy.delegation_digest` reset), and `apps/server/src/auth/routes.ts` (registered logout now invokes `services.delegations ?? delegationStore` `revokeAllForUser`).
- Updated documentation (`DATABASE`, `AUTHENTICATION`, `AI_AGENT`, `MCP`, `DECISION`, `KNOWN_ISSUES`, `HANDOFF`, `PROGRESS`, `DEVELOPMENT_PLAN`, `CHANGELOG`, `FLOW`, `TESTING`, `README`, `ARCHITECTURE`). Zero live orders, catalogue edits, reseeds, commits, or pushes.

## P7A-003 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Recorded owner-performed registered-user browser verification of `POST /api/agent/chat` separately from automated/agent runs (Test 1 personalized Hinglish search with genuine dairy + peanut exclusions returning `D2114`/`D2421` only and excluding `D0618`/`D1815`; Test 2 model-level refusal on unauthorized `place_order`, distinguished from deterministic backend `checkToolAuthorization()`).
- Read-only hosted DB audit confirmed `8/8` matching LF checksums, `mcp_delegations` `2/2` revoked (`0` active, `0` bad audience/scope/digest/TTL), `evaluation_tokens` `204` issued / `197` revoked (`7` pre-existing untouched), `120` restaurants / `3,000` dishes untouched, `28` orders total (`0` created in Phase 7A), and `14/14` RLS tables enabled.
- Re-verified `npm.cmd run verify` (`345/345` tests across 16 files), `db:migrate:status`, `db:verify`, `test:runtime`, secret/artifact scan, and published final Phase 7A Git checkpoint to `origin/main`. Zero code/schema/dependency edits since `P7A-002`.

## P7B-001 / P7C-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql` (local, **NOT deployed** pending owner authorization), `model AgentConversation` & `model AgentMessage` in `schema.prisma`, `apps/server/src/agent/{conversations,authorization}.ts`, `scripts/verify-agent-phase7bc.mjs`, `tests/agent-phase7bc.test.ts` (`9` suites), and `docs/CONVERSATIONS_STREAMING.md` (`DEC-095`–`DEC-098`).
- Extended `packages/shared/src/agent.ts` (conversation schemas, `agentPendingCheckoutSchema`, `agentPendingCancellationSchema`, `agentStreamEventSchema`, `ttftMs`), `apps/server/src/agent/{service,routes,guardrails,prompt}.ts` (hybrid Postgres/memory store, `ConfirmationVault`, deterministic confirmation state machine, per-conversation mutex, `POST /api/agent/conversations` CRUD, `POST /api/agent/chat/stream` SSE, compact `untrusted_data` payload optimization), `tests/agent.test.ts`, and `scripts/check-docs.mjs`.
- Updated `README.md`, `ARCHITECTURE.md`, and docs (`AI_AGENT`, `AUTHENTICATION`, `CART`, `CHANGELOG`, `CHECKOUT`, `DATABASE`, `DECISION`, `DEVELOPMENT_PLAN`, `FLOW`, `HANDOFF`, `KNOWN_ISSUES`, `MCP`, `ORDER_LIFECYCLE`, `PROGRESS`, `SECURITY`, `TESTING`, `WALKTHROUGH`).
- Verified live Scenarios A–G on `127.0.0.1:46175` (`SIMULATOR_ENABLED=false`, `0` orders, both eval tokens revoked). Zero commits, pushes, deployments, catalogue changes, or frontend edits.

## P7B-002 / P7C-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Hardened & deployed owner-authorized `20261225000200_agent_conversations` (`9/9` matching LF checksums, SHA-256 `f0b19bfa6a1e959d6158bba966057b7e0ffb2be6bd8092183969b250322ec6e7`, **`16/16` RLS tables enabled**). Updated `packages/database/src/client.ts` (`=14`) and `scripts/verify-runtime.mjs` (`DEC-099`).
- Enforced production fail-closed storage (`allowMemoryFallback: config.NODE_ENV !== "production"`), added `reconcileRecommendationsWithReply()`, `resolveOrdinalReference()`, `recommendations` SSE event & response field (`DEC-100`), added `add_to_cart` schema guidance (Scenario C **`12850 → 8675` tokens**) and granular phase timing telemetry (`DEC-101`).
- Verified `npm.cmd run verify` (`356/356`, `17` files), `db:migrate:status`, `db:verify`, `test:runtime`, restart persistence (`46178`), live Postgres Scenarios A–G (`46177`, `0` orders, both tokens revoked), and `test:mcp -- 46179`. Zero commits or pushes.

### P7C-002 follow-up (`AGENT_TIMEOUT` & allergen wording fixes) · 2026-12-25 · Google Antigravity

- Added atomic single-transaction `saveTurn()` in `apps/server/src/agent/conversations.ts` (`$executeRaw` for `void` advisory lock), combined lock/context SQL in `packages/commerce/src/checkout/transaction.ts` and `apps/server/src/auth/delegation.ts`, uncontended lock reload skip, verified immutable 8-tool schema reuse (`mcp-client.ts` + `service.ts`), `parseSimpleQuantityFollowUp()` real-MCP fast-path, `agt-` idempotency keys, duplicate-failed-call guard, `TERMINAL_BUSINESS_ERROR_CODES` stop, and bounded 5s read-only reconciliation on mutation timeout (`DEC-102`).
- Added strict allergen wording rule `1b` in `prompt.ts` and deterministic English/Hinglish `sanitizeAllergenSafetyClaims()` in `guardrails.ts` (`DEC-103`).
- Added 5 regression test suites in `tests/agent-phase7bc.test.ts` and reusable `scripts/verify-agent-restart.mjs`. Verified live before/after latency & allergen wording on `46183`/`46184` (`0` orders, tokens revoked).

## P7B-003 / P7C-003 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `DEC-104` customer-facing `Asia/Kolkata` (`IST`) expiry formatting reusing `formatCustomerTime()` in `authorization.ts`, `guardrails.ts` (`formatUtcTimestampsForCustomer()`, collapsing accidental duplicate `IST`), `prompt.ts` rule `6`, and `service.ts` (`expiresAtDisplay` in model-facing `preview_order` output only, preserving UTC ISO strings in DB & API contracts), plus regression test in `tests/agent-phase7bc.test.ts`.
- Recorded all **9/9** owner-performed registered-user browser verification tests (including historical Test 4 `504 AGENT_TIMEOUT` failure & passing re-test, plus browser-observed Test 9 SSE timeline), read-only hosted DB audit (`9/9` checksums, `16/16` RLS, `9/9` delegations revoked, `221/214` eval tokens with `recentUnrevoked: []`, `28` orders, `0` duplicate events), remaining limitations, and Phase 8 UI requirements.
- Finalized Phase 7B/7C Git checkpoint on `main` (`362/362` tests, `17` files). Zero deployments, zero catalogue changes, zero Phase 8 implementation.

## P8A-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Updated `ARCHITECTURE.md` Mermaid diagram to match the implemented Express boundary (Next.js calls Express `/api/agent/*`, `/api/cart`, and `/approve`; Express hosts Genie agent, Gemini SDK, and `/mcp`).
- Added scoped Editorial Warm Neo-Brutalism tokens & reduced-motion animations in `apps/web/src/app/globals.css` (leaving `.account` styles intact for `/login`, `/signup`, `/profile`, `/approve`), linked `/chat` from `apps/web/src/app/page.tsx`.
- Added zero-dependency XSS-hardened Markdown parser & React renderer (`apps/web/src/lib/markdown-parser.ts`, `apps/web/src/components/safe-markdown.tsx`), pure incremental SSE/cart helpers (`apps/web/src/lib/agent-stream.ts`), browser Express client (`apps/web/src/lib/agent-api.ts`), `/chat` page (`apps/web/src/app/chat/page.tsx`), modular UI (`apps/web/src/components/chat/{chat-workspace,conversation-sidebar,recommendation-cards,cart-panel,tool-status-pill}.tsx`), and unit tests (`tests/web-phase8a.test.ts`). Zero new dependencies, zero backend/schema changes, zero commits/pushes.

## P8A-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Cleaned up homepage (`apps/web/src/app/page.tsx` + `apps/web/src/components/home-shell.tsx`): removed dev badge & health status pill (backend `/health` and `/health/db` untouched), added auth-aware top-right nav & single primary `"Open Genie Chat"` CTA when signed in (clean `"Create account"` + `"Sign in"` when signed out).
- Redesigned `/profile` (`apps/web/src/app/(account)/profile/page.tsx`) with editorial read-only summary view by default and explicit `"Edit profile"` toggle (`"Save changes"` / `"Cancel"`), preserving exact `GET/PATCH /api/profile` contract and validation.
- Fixed three owner-reported bugs: continuous Markdown `<ol start={n}>` numbering across nested bullets (`markdown-parser.ts`, `safe-markdown.tsx`), cart `"1 item"` / `"N items"` pluralization (`cart-panel.tsx`), and explicit cross-restaurant replacement prompt guidance (`clear` → `add` while preserving `CART_RESTAURANT_CONFLICT` terminal guardrail in `apps/server/src/agent/prompt.ts`).
- Added regression tests in `tests/web-phase8a.test.ts` and `tests/agent-phase7bc.test.ts` (`18` files / `369` tests), recorded owner browser verification, and published `P8A-002` to `origin/main`.

## P8B-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `CheckoutPreviewCard` and `CancellationConfirmCard` (`apps/web/src/components/chat/checkout-preview-card.tsx`), extended `apps/web/src/lib/agent-stream.ts` for checkout/approval/order/cancellation SSE events (never exposing `confirmationId`/`confirmationDigest`), and wired cards into `apps/web/src/components/chat/chat-workspace.tsx` delegating all confirmation authority to `POST /api/agent/chat/stream`.
- Upgraded high-value `/approve` CTA in `apps/web/src/components/chat/cart-panel.tsx` (`total > 2000 || requiresHighValueApproval`) and added `"Back to chat"` links on every state view of `apps/web/src/app/(account)/approve/page.tsx`.
- Installed pinned `@playwright/test@1.66.1` (`0` vulnerabilities, `DEC-106`), added `playwright.config.ts`, `test:e2e` script, Vitest `--exclude "tests/e2e/**"`, `.gitignore`/`eslint.config.mjs` entries, and deterministic 4-gate G1 E2E suite (`tests/e2e/chat-phase8b.spec.ts`). Zero DB/migration/RLS changes, zero live orders, zero commits/pushes.

## P8B-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Fixed `/approve` `"Back to chat"` button contrast clash in `apps/web/src/app/globals.css` (`.account .panel a:not(.primary):not(.genie-cta)` + explicit white non-underlined `.primary`/`.genie-cta` links).
- Added in-chat cookie-only `ApprovalsDrawer` (`apps/web/src/components/chat/approvals-drawer.tsx`) wired strictly to `/api/orders/approvals/{pending,approve,reject}` with fresh password reauth and pending indicator badge in `ConversationSidebar` (standalone `/approve` preserved).
- Upgraded `CartPanel` visual polish (illustrated empty basket SVG, header bag icon, restaurant/ETA badges, dashed receipt divider, `aria-hidden="true"` decorative marks).
- Added crisp Next.js App Router SVG favicon (`apps/web/src/app/icon.svg`).
- Verified `npm.cmd run verify` (`370/370` Vitest tests, `0` warnings, Next.js `16.5.3` build), `npm.cmd run test:e2e` (`4/4` Playwright G1 gates), secret/artifact scan, and published `P8B-002` to `origin/main`.

## P9A-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `publicOrderTrackingSchema` (stripping `delivery.label` & `nextTransitionAt`), `orderStreamEventSchema`, and `isTerminalOrderStatus()` in `packages/shared/src/lifecycle.ts` (`DEC-107`).
- Implemented owner-scoped `GET /api/orders/:orderId/stream` SSE endpoint in `apps/server/src/orders.ts` reusing `lifecycle.trackOrder()` with pre-stream `404 ORDER_NOT_FOUND` isolation, immediate `snapshot`, `Last-Event-ID` catch-up, heartbeats, clean terminal closure, and timer cleanup.
- Added pure deduplicating `apps/web/src/lib/order-stream.ts` and accessible `apps/web/src/components/chat/orders-drawer.tsx` wired into `ConversationSidebar` and `ChatWorkspace` with bounded exponential reconnect backoff & `formatCustomerTime()` IST timeline.
- Added `tests/order-stream.test.ts` and Playwright Gate 5 in `tests/e2e/chat-phase8b.spec.ts`. Zero DB migrations, zero live orders, zero Gemini calls, zero commits/pushes.

## P9A-002 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added `apps/web/next.config.ts` with `devIndicators: false` so Next.js DevTools no longer overlaps the bottom-left sidebar footer during local development.
- Upgraded `ConversationSidebar` footer links into a 2×2 editorial button grid (`Orders`, `Profile`, `Approvals`, `Home`) with inline icons, neo-brutalist hover states, and saffron pending badge on `Approvals` while preserving exact labels, routes, and Playwright selectors.
- Added reusable `apps/web/src/components/chat/editorial-loader.tsx` (animated 3-bar `#141414`/`#1652F0`/`#F9A83B` equalizer on `#EED8FF` pill, `prefers-reduced-motion` compliant) and wired it into conversation switching, `OrdersDrawer`, and `ApprovalsDrawer`.
- Replaced `CartPanel` bag emoji icon with `https://img.icons8.com/clouds/1200/food-cart.jpg` (`<img>`, `alt=""`, `aria-hidden="true"`, `object-contain`, zero ESLint warnings).
- Recorded owner-performed registered-user browser verification of live `PLACED` order display, `IST` timeline, and status progression (zero new live orders created); verified `npm.cmd run verify` (`374/374` Vitest tests, `0` warnings, Next.js `16.5.3` build), `npm.cmd run test:e2e` (`5/5` Playwright gates), secret/artifact scan, and published `P9A-002` to `origin/main`.

## P9B-001 · 2026-12-25 · Google Antigravity (Gemini Helium, High)

- Added zero-migration preference memory contracts (`packages/shared/src/preferences.ts`), derivation & tie-breaker service (`packages/commerce/src/preferences/index.ts`), and owner-scoped HTTP endpoints (`apps/server/src/preferences.ts`: `GET /api/preferences/memory`, `DELETE /api/preferences/memory`, `POST /api/preferences/reset`) reusing `orders`, `order_items`, `restaurants`, `dishes`, and append-only `idempotency_records` reset markers (`DEC-108`).
- Wired fail-open soft taste hint injection (`2000ms` timeout) into `apps/server/src/agent/service.ts` and Rule `1c` in `apps/server/src/agent/prompt.ts` enforcing `Hard Constraint > Memory`.
- Added Editorial Warm Neo-Brutalism **Taste & Preference Memory** section on `/profile` (`apps/web/src/components/profile/preference-memory-section.tsx`) with explicit safety precedence notice and inline reset confirmation dialog.
- Added `tests/preference-memory.test.ts` and Playwright Gate 6 in `tests/e2e/chat-phase8b.spec.ts`. Zero DB migrations, zero RLS changes, zero live orders, zero Gemini calls, zero commits/pushes.

## P9B-002 · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- Added `apps/web/src/app/loading.tsx` rendering `EditorialLoader` centered on `#FCFBF2` for Next.js App Router Suspense transitions.
- Added lightweight, hydration-safe `apps/web/src/components/route-transition-loader.tsx` mounted in `apps/web/src/app/layout.tsx` (top `#1652F0` progress bar + `EditorialLoader` pill on internal route clicks across `/`, `/chat`, `/profile`, `/approve`, `/login`, `/signup`; clears automatically on `usePathname()` change or `6000ms` fallback; `prefers-reduced-motion` compliant; non-blocking `pointer-events-none`).
- Recorded owner-performed registered-user browser verification of Phase 9B **Taste & Preference Memory** on `/profile`; marked Phase 9 (G2/G3) complete after `npm.cmd run verify`, `npm.cmd run test:e2e`, secret/artifact scan, and push to `origin/main`.

## Pre-Phase 10 UX & Agent Bugfix Pass · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- **Timeline-anchored recommendation cards:** Attached `recommendations` directly to each owning `UiMessage` via `setMessageRecommendations()` & `attachRecommendationsToMessages()` (`apps/web/src/lib/agent-stream.ts`, `apps/web/src/components/chat/chat-workspace.tsx`) so newer turns always render below older recommendation cards (both live SSE and restored history).
- **Explicit `"non-veg only"` search filter:** Added strict optional `vegType: "veg" | "egg" | "nonveg"` (`packages/shared/src/commerce.ts`, `packages/commerce/src/policy.ts`, `apps/server/src/mcp/schemas.ts`) and updated Rule `3` in `apps/server/src/agent/prompt.ts` to pass `vegType:"nonveg"` on explicit non-veg/chicken/mutton/fish/meat requests while keeping `profile.diet = "nonveg"` unrestricted otherwise.
- **No redundant city prompts:** Tightened Rule `3` in `apps/server/src/agent/prompt.ts` so Gemini uses the saved profile city automatically via MCP instead of asking `"Aap kis city mein hain?"`.
- **`"one more"` / `"ek aur"` increment fast-path:** Added `parseSimpleQuantityDelta()` (`apps/server/src/agent/authorization.ts`), wired into the single-item real-MCP fast-path (`apps/server/src/agent/service.ts`), incrementing the active cart item without calling Gemini or triggering `CART_RESTAURANT_CONFLICT`.
- **Human-friendly restaurant conflict copy:** Updated `formatTerminalBusinessReply()` (`apps/server/src/agent/service.ts`) so `CART_RESTAURANT_CONFLICT` returns natural customer wording naming the existing restaurant when known, never leaking raw error codes or developer instructions.
- **Interactive `CartPanel` controls:** Wired `−`/`+` quantity steppers, item `Remove`, and `Clear` buttons directly to existing authenticated `PATCH`/`DELETE /api/cart*` routes with `expectedVersion` optimistic concurrency (`apps/web/src/lib/agent-api.ts`, `apps/web/src/components/chat/cart-panel.tsx`, `apps/web/src/components/chat/chat-workspace.tsx`), disabling controls while in flight and refreshing on `409` conflicts.

## P10-001 · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- **Onboarding location UX (`DEC-109`):** Removed raw visible `Latitude`/`Longitude` inputs from `/profile` (`apps/web/src/app/(account)/profile/page.tsx`); added `apps/web/src/lib/location-picker.ts` reusing `@twiggy/shared` `cityCentres` to auto-populate hidden valid coordinates, plus optional `"Use my current location"` button (`navigator.geolocation`) with `"Using exact location"` pill, `"Use city center"` reset, and graceful fallback messaging.
- **Production hardening:** Added optional `TRUST_PROXY` (`"true"`, `"false"`, or `1..10`, default `false`) in `apps/server/src/config/env.ts` and wired `app.set("trust proxy", config.TRUST_PROXY)` in `apps/server/src/app.ts`; added `poweredByHeader: false` and baseline HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`) in `apps/web/next.config.ts`; updated `.env.example` with `TRUST_PROXY` and `MAX_SERVICE_RADIUS_KM`.
- **Deployment runbook:** Created `docs/DEPLOYMENT.md` covering backend/frontend env vars, reverse-proxy settings, Supabase production checklist, post-deploy smoke tests, and rollback plan.
- **Tests:** Added `TRUST_PROXY` config validation tests (`tests/foundation.test.ts`) and city-center/geolocation fallback tests (`tests/web-phase8a.test.ts`). Zero DB migrations, zero RLS changes, zero live orders, zero commits/pushes.

## P10-002 · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- Grouped canonical supported-cities `<select>` dropdown (`SUPPORTED_CITIES` from `@twiggy/shared` `cityCentres`) directly alongside the optional **"Use my current location"** GPS button inside `/profile` (`apps/web/src/app/(account)/profile/page.tsx`), clearing any prior GPS override via `selectCityLocation()` on city switch.
- Added unit assertions for `SUPPORTED_CITIES` and `selectCityLocation()` in `tests/web-phase8a.test.ts`.
- Marked Phase 10 complete at `P10-002` after `npm.cmd run verify`, `npm.cmd run test:e2e`, secret/artifact scan, and push to `origin/main`.

## Post-Phase 10 · Discovery & Profile Location Invariants · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- **Unified `discovery` search & zero-result diagnostics (`DEC-110`):** Updated `packages/commerce/src/index.ts` so `resource === "discovery"` matches free-text `q` across restaurant name, cuisine, restaurant ID, dish name, and dish ID (trimmed, case-insensitive, uppercased IDs; relevance ranked across both restaurant and matching dishes) while keeping `restaurants`/`restaurant` scoped to restaurant name/ID and `cuisines` scoped to cuisine. Added aggregate-only `filterDiagnostics` (`{ existedInCity, filteredDishCount, blockedBy }` in `packages/shared/src/commerce.ts`) on zero-result `discovery` queries under the same owner-scoped RLS city boundary without leaking restricted dish details. Updated `search_restaurants` MCP tool output (`apps/server/src/mcp/tools.ts`) and Genie Rule `3` (`apps/server/src/agent/prompt.ts`) so empty filtered results explain active constraints instead of falsely claiming items do not exist.
- **Atomic profile city & delivery location invariant:** In `apps/server/src/auth/store.ts` inside `pg_advisory_xact_lock`, validated `isServiceableCityLocation(city, delivery, readServiceRadiusKm())` returning `"unserviceable"` (`422 DELIVERY_LOCATION_UNSERVICEABLE` in `apps/server/src/auth/routes.ts`), kept rejecting non-simulated address mismatches with `"city"`, and atomically synced `address` to `location(fields.city)` whenever `fields.city` changes for `evaluation`, missing address, or `address.simulated === true`. Updated sentinel checks in `apps/server/src/{cart,commerce,mcp/tools}.ts`.
- **Tests:** Added `tests/invariants.test.ts` covering unified `discovery` matching, strict resource scoping, budget/diet/allergen `filterDiagnostics`, and `Mumbai -> Pune` atomic city/location sync. Verified all 5 workspace builds and **`22` Vitest files / `389` tests** passing.

### `LOCATION_UNAVAILABLE` root-cause fix (`DEC-111`) · 2026-12-26 · Google Antigravity (Gemini Helium, High)

- **Optional `city` contract & tool docs:** Updated `city` description on `searchInput` (`apps/server/src/mcp/schemas.ts`) to explicitly state it is optional and must be omitted unless the user names a city (never guessed), aligned `searchInput.shape.q` description with `DEC-110`, and updated `search_restaurants` description in `apps/server/src/mcp/tools.ts`.
- **Fresh per-turn `profile.city` context:** Added optional `loadProfile` dependency on `createAgentService` (`apps/server/src/agent/service.ts`), wired in `apps/server/src/app.ts` to `(services?.repo ?? store).profile(user)`, injecting only the fresh non-sensitive `city` summary per turn (`2000ms` fail-open timeout, zero stale cache, zero address/coordinate exposure).
- **Prompt & error guidance:** Updated Rule `3` in `apps/server/src/agent/prompt.ts` to explicitly omit `city` unless named and retry immediately with `city` omitted on accidental mismatch; updated `LOCATION_UNAVAILABLE` in `apps/server/src/mcp/results.ts` from `"Check your delivery city."` to actionable mismatch guidance mentioning omitting `city` or updating `/profile`.
- **Non-PII observability & tests:** Added structured warning `{ event: "mcp_tool_error", toolName: "search_restaurants", errorCode, hasExplicitCityArg }` in `apps/server/src/mcp/tools.ts` when `search_restaurants` fails with `LOCATION_UNAVAILABLE`, plus `Invariant 3` regression tests in `tests/invariants.test.ts` (**`22` Vitest files / `392` tests passing**).

### Stream resilience, error observability & `LOCATION_UNAVAILABLE` scoping (`DEC-112`) · 2026-12-27 · Google Antigravity (Gemini Helium, High)

- **Fail-fast provider retries & error propagation:** Set `maxRetries: 0` on `streamText`/`generateText` in `defaultModelRunner` (`apps/server/src/agent/service.ts`) so Gemini `429`/`5xx` backoff cannot silently consume the 60s budget; extracted `consumeModelFullStream()` to rethrow `part.type === "error"`.
- **Sanitized diagnostics & `AI_RATE_LIMITED`:** Added `classifyProviderError()` + `sanitizeErrorSnippet()` logging non-PII `errorName`, `httpStatus`, `providerCode`, and redacted/truncated `errorMessage` in `logTurnMetrics`; mapped `429`/`RESOURCE_EXHAUSTED` to `AgentServiceError(429, "AI_RATE_LIMITED")`; emitted non-PII `agent_profile_load_timeout` warning on the `2000ms` `loadProfile` fail-open timer.
- **SSE keepalive & stuck pill fix:** Added `12000ms` `: keepalive\n\n` heartbeats to `POST /api/agent/chat/stream` (`apps/server/src/agent/routes.ts`) with clean `finally` teardown; cleared `activeTool` (`PROCESSING…`) on `error` in `reduceAgentStreamEvent()` (`apps/web/src/lib/agent-stream.ts`) and on `error`, premature close, and `finally` in `apps/web/src/components/chat/chat-workspace.tsx`.
- **Loose-end cleanup & tests:** Scoped `"Omit city to search the saved delivery city..."` strictly to `SearchError("LOCATION_UNAVAILABLE")` (`apps/server/src/mcp/results.ts`), keeping address wording for `CartError`. Synced `README.md` to `397` tests and marked the prior `96%` M6 eval score as measured pre-`31c4f53`/`ab1eabe`. Added regression tests in `tests/invariants.test.ts` and `tests/web-phase8a.test.ts` (**`22` Vitest files / `397` tests passing**).
