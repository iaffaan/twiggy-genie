# Engineering decision log

Append every meaningful technology, library choice or installation, algorithm, architecture, database, authentication, security, API, refactor, performance, approach change and deployment decision. Copy the fields below with the next sequential ID. Record only alternatives actually considered and actual reasoning. Retain history. When replacing a decision mark it superseded and link both entries. Proposed entries authorize no implementation. Verification methods describe checks to run. Outcomes belong in the session record.

## DEC-001 · Reproducible fixture audit

- Decision ID — DEC-001
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Accepted
- Problem — Audit both formats without installing application dependencies.
- Context — Python 3.12.10 is available and descriptions include commas and hostile text.
- Selected approach — Use Python 3.10+ standard json and csv readers, typed ID comparison, counters and a generated Markdown report.
- Alternatives considered — Manual inspection, a custom Node CSV parser or a package.
- Why this approach was selected — Standard parsers handle quoted fields and the program can be rerun on every snapshot.
- Why other approaches were rejected — Sampling misses rows, writing a parser adds edge cases and installing packages exceeds scope.
- Advantages — No installation and deterministic output.
- Disadvantages — Contributors need Python.
- Trade-offs — One isolated Python tool alongside a proposed TypeScript app.
- Affected files — scripts/analyze_dataset.py, docs/DATASET_ANALYSIS.md
- Verification method — Run twice, compare hashes and cross-check with Node and PowerShell.
- Related decisions — DEC-003

## DEC-002 · Repository continuity

- Decision ID — DEC-002
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Accepted
- Problem — A usage limit can interrupt work at any time.
- Context — Codex and Antigravity will alternate.
- Selected approach — Use AGENTS.md as canonical guidance with immediate handoff updates, an append-oriented log and execution records.
- Alternatives considered — Separate agent rulebooks or chat-only handoffs.
- Why this approach was selected — A new session can compare shared records to Git.
- Why other approaches were rejected — Independent instructions drift and another agent may lack the conversation.
- Advantages — Recoverable checkpoints and explicit supersession.
- Disadvantages — Several documents require upkeep.
- Trade-offs — Small incremental edits in exchange for reliable history.
- Affected files — AGENTS.md, GEMINI.md, docs/HANDOFF.md, docs/FLOW.md, docs/DECISION.md, docs/PROGRESS.md, docs/CHANGELOG.md
- Verification method — Check ordered links and recover current scope from handoff and status.
- Related decisions — DEC-001

## DEC-003 · Catalog source and identity

- Decision ID — DEC-003
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Proposed
- Problem — Avoid duplicate imports and accidental menu merges.
- Context — Both exports agree. Names repeat even inside menus. Spice 0 appears 430 times.
- Selected approach — Validate JSON, seed by original IDs, retain zero and use CSV for independent checks.
- Alternatives considered — Seed CSV or merge by display name.
- Why this approach was selected — JSON already expresses booleans and lists. Original IDs are required by tests.
- Why other approaches were rejected — CSV needs extra conversions. A name merge loses distinct records.
- Advantages — Repeatable ingestion and stable references.
- Disadvantages — Some menus require disambiguation.
- Trade-offs — Preserve fixture fidelity while documenting schema exceptions.
- Affected files — docs/DATASET_ANALYSIS.md, docs/KNOWN_ISSUES.md, ARCHITECTURE.md
- Verification method — Seed twice and compare IDs, flags and counts to the audit.
- Related decisions — DEC-001, DEC-004

## DEC-004 · TypeScript workspace and persistence

- Decision ID — DEC-004
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Superseded for provider by [DEC-007](#dec-007--supabase-hosting-and-proposed-identity-split). Remaining scope proposed at intake.
- Problem — Support two interfaces without duplicating commerce rules.
- Context — Node satisfies documented baseline requirements. Package combinations remain untested.
- Selected approach — npm workspaces, Next.js web, Express with official MCP SDK and Zod, Prisma and PostgreSQL. Evaluate Neon, Vercel and Railway or Render.
- Alternatives considered — Separate repositories, independent MCP service, embedded database.
- Why this approach was selected — A shared service keeps ownership and safety checks consistent. Relational transactions fit single-use checkout.
- Why other approaches were rejected — Separate releases increase coordination. Embedded storage complicates shared hosted writes.
- Advantages — One policy implementation and independent web deployment.
- Disadvantages — The backend serves two protocols and needs integration tests.
- Trade-offs — Fewer services with a shared backend failure domain.
- Affected files — ARCHITECTURE.md, docs/DEVELOPMENT_PLAN.md
- Verification method — Check stable peers, clean build, DB transaction race, hosted streaming and real client.
- Related decisions — DEC-003, DEC-005

## DEC-005 · Authentication and purchase authority

- Decision ID — DEC-005
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Proposed
- Problem — Prevent another user or retrieved text from authorizing a purchase.
- Context — Clients share tools and hostile data attempts to bypass approval.
- Selected approach — Derive identity from verified credentials, omit descriptions from prompts and consume a versioned preview transactionally after approvals.
- Alternatives considered — Prompt-only enforcement or reusable preview IDs.
- Why this approach was selected — Backend checks apply to direct tool calls and make stale or repeated submissions detectable.
- Why other approaches were rejected — Prompt compliance cannot constrain direct calls. Reuse allows duplicate orders.
- Advantages — Central policy with auditable state transitions.
- Disadvantages — External human approval mechanism remains open.
- Trade-offs — Extra round trips for explicit consent.
- Affected files — docs/SECURITY.md, docs/FLOW.md, ARCHITECTURE.md
- Verification method — Two-user, expiry, mutation, replay, injection and high-value tests through a real client.
- Related decisions — DEC-004, DEC-006

## DEC-006 · Evaluation coverage

- Decision ID — DEC-006
- Date — 2026-12-23
- Agent — Codex
- Development phase — 0
- Status — Proposed
- Problem — Measure behavior without concealing contradictory examples.
- Context — Two intents have catalog conflicts. Some constraints appear only in prose.
- Selected approach — Run all 40 unchanged, score events and database state, report unmet checks, add separate controls.
- Alternatives considered — Sample 25 or edit failing examples.
- Why this approach was selected — All city variants remain visible and supplemental tests exercise unreachable branches.
- Why other approaches were rejected — Sampling loses coverage and editing fixtures breaks comparability.
- Advantages — Transparent denominator and actionable evidence.
- Disadvantages — More live calls and cost.
- Trade-offs — Broader coverage with explicit unresolved outcomes.
- Affected files — docs/EVALUATION.md, docs/TESTING.md, README.md
- Verification method — Reconcile per-ID evidence, totals and failure reruns.
- Related decisions — DEC-005

## DEC-007 · Supabase hosting and proposed identity split

- Decision ID — DEC-007
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Choose one database host while preserving evaluator access.
- Context — Owner confirmed Supabase. Authentication remains proposed pending compatibility tests.
- Selected approach — Supabase hosted PostgreSQL with Prisma. For registered users Express could verify Supabase Auth signatures, issuer, audience and expiry and map subject to an internal owner. POST /api/eval/token must create a fresh temporary identity and supplied profile per call, returning only { "token": "..." }. Resolve its separate scoped, expiring bearer at /mcp to the same owner abstraction.
- Alternatives considered — Neon, embedded storage, raw SQL and mandatory interactive login for every client.
- Why this approach was selected — Owner preference combines managed relational storage with an optional identity service. Foreign keys and atomic transactions protect order relationships. Prisma keeps typed queries and versioned migrations.
- Why other approaches were rejected — Neon conflicts with the provider choice. Embedded files complicate shared writes, manual SQL needs separate typing and interactive login breaks evaluation.
- Advantages — One ownership policy across both identity paths.
- Disadvantages — Two credential validators and provider-specific setup.
- Trade-offs — Enforce owner predicates in application code. Add RLS where appropriate and test actual role privileges because privileged connections can bypass policies. Keep secret keys server-only.
- Affected files — ARCHITECTURE.md, docs/SECURITY.md, docs/DEVELOPMENT_PLAN.md
- Verification method — Later test pooling, migrations, role policies, forged credentials, cross-user access and fresh tokens with a real MCP client.
- Related decisions — Supersedes [DEC-004](#dec-004--typescript-workspace-and-persistence) for provider only. DEC-005

## DEC-008 · Workspace and development commands

- Decision ID — DEC-008
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Coordinate three local projects on Windows.
- Context — One repository and npm.cmd available.
- Selected approach — Private npm workspaces, one lock, sequential shared build then concurrently -k for web and server. Use tsx watch for API edits.
- Alternatives considered — Nx, separate installs, shell background operators.
- Why this approach was selected — npm links local packages and concurrently manages sibling processes.
- Why other approaches were rejected — No build cache needed yet and shell job syntax varies.
- Advantages — Independent app commands.
- Disadvantages — Shared edits require rebuilding.
- Trade-offs — Repeat a small compile to make clean starts predictable.
- Affected files — package.json and workspace manifests
- Verification method — Run npm ci, dev, individual commands and start.
- Related decisions — DEC-004, DEC-009

## DEC-009 · Dependency selection before installation

- Decision ID — DEC-009
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Select stable compatible packages.
- Context — Registry latest and peer metadata checked on Node 22.23.2. Next needs >=20.9, Express >=18, Helmet >=22 and Vitest supports ^22.12.0.
- Selected approach — Pin versions in manifests. Next App Router, React, Tailwind PostCSS, Express, Helmet, cors and Zod. Use local TS 6.0.3, Node 22 types, ESLint 10 with Next and Hooks plugins, typescript-eslint and Prettier.
- Alternatives considered — TS 7.1.2, eslint-config-next, UI kits and global compiler.
- Why this approach was selected — Plugins cover framework rules and Zod works on both sides.
- Why other approaches were rejected — typescript-eslint 8.77 requires TS below 6.1. The preset pulls eslint-plugin-react whose peer range stops at ESLint 9. Extra UI packages have no current use.
- Advantages — Explicit versions and minimal runtime.
- Disadvantages — Direct plugin setup requires maintenance.
- Trade-offs — Review pins on upgrades to keep reproducible installs.
- Affected files — All package.json files, eslint.config.mjs
- Verification method — Inspect npm ls, typecheck, lint and build.
- Related decisions — DEC-008

## DEC-010 · Local installation and lockfile

- Decision ID — DEC-010
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Reproduce exact dependency resolution.
- Context — DEC-009 selected compatible ranges before installation.
- Selected approach — Installed the pinned manifests with npm.cmd install --no-fund --strict-peer-deps and retained root package-lock.json. Kept npm 12 script restrictions.
- Alternatives considered — Workspace locks or globally approving dependency scripts.
- Why this approach was selected — One graph exposes peer conflicts during install.
- Why other approaches were rejected — Multiple locks diverge and blanket script approval increases risk.
- Advantages — Reproducible npm ci.
- Disadvantages — Platform optional packages can vary.
- Trade-offs — Test native binaries directly since npm blocked esbuild postinstall.
- Affected files — package-lock.json
- Verification method — Compare lock hashes and run clean build, dev and tests.
- Related decisions — DEC-008, DEC-009

## DEC-011 · Shared ESM contracts and strict TypeScript

- Decision ID — DEC-011
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Catch response drift before rendering.
- Context — Node executes server JS directly while Next bundles web code.
- Selected approach — Compile Zod strict schemas and inferred types to shared ESM and declarations. NodeNext with .js imports on server, bundler resolution in Next, strict base with unused checks.
- Alternatives considered — Source-only TS imports, duplicated interfaces and CommonJS.
- Why this approach was selected — Both runtimes import one compiled package. Extra response keys fail validation.
- Why other approaches were rejected — Raw TS would require loader assumptions and interfaces cannot check network data.
- Advantages — Runtime and compile-time coverage.
- Disadvantages — Requires shared compile first.
- Trade-offs — Two resolution settings match the actual hosts.
- Affected files — tsconfig.base.json, tsconfig.json, workspace tsconfigs and packages/shared/src/index.ts
- Verification method — Reject malformed payloads and exercise production imports.
- Related decisions — DEC-008

## DEC-012 · Configuration and HTTP boundary

- Decision ID — DEC-012
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Fail safely on invalid configuration and unexpected requests.
- Context — Phase 1 has no credentials or database.
- Selected approach — Native Node optional .env in server workspace, Zod validation, Next public URL at build, Helmet, exact CORS origin, capped JSON, response allowlist and metadata logs.
- Alternatives considered — Required future secrets, wildcard CORS and full request logging.
- Why this approach was selected — Local defaults work offline and metadata excludes tokens.
- Why other approaches were rejected — Wildcards widen browser access and request dumps risk disclosure.
- Advantages — Testable app factory and generic errors.
- Disadvantages — Limited debugging detail.
- Trade-offs — Keep local setup small and add identity controls later.
- Affected files — .env.example, apps/server/src, apps/web/src/lib/health.ts
- Verification method — Check invalid environment, headers, CORS, log fields and responses.
- Related decisions — DEC-007, DEC-011

## DEC-013 · Verification workflow

- Decision ID — DEC-013
- Date — 2026-12-23
- Agent — Codex
- Development phase — 1
- Status — Accepted
- Problem — Test real boundaries without external accounts.
- Context — Windows workstation and uncommitted Markdown records.
- Selected approach — Vitest with Supertest, real ephemeral fetch, Node structural docs check and sequential verify.
- Alternatives considered — Browser suite now, manual links and parallel builds.
- Why this approach was selected — HTTP assertions run without a fixed port. Sequential tasks avoid concurrent output writes.
- Why other approaches were rejected — Full browser automation adds dependencies and manual checks miss missing references.
- Advantages — Fast feedback with clean install support.
- Disadvantages — Structural checks cannot establish factual accuracy.
- Trade-offs — Keep interactive smoke checks separate.
- Affected files — tests/foundation.test.ts, scripts/check-docs.mjs, package.json
- Verification method — Run verify and exercise page against running API.
- Related decisions — DEC-002, DEC-010

## DEC-014 · Database dependency selection

- Decision ID — DEC-014
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Match CLI, generated client and PostgreSQL driver.
- Context — Node 22.23.2 and TS 6.0.3 satisfy 7.10.1 engines and peers.
- Selected approach — Pin prisma, @prisma/client and @prisma/adapter-pg at 7.10.1 with pg and @types/pg 8.23.1. Reuse Zod.
- Alternatives considered — CLI 8.0.1 and legacy Prisma configuration.
- Why this approach was selected — Latest stable client and adapter match the 7 CLI. pg satisfies the adapter range and supports read-only preflight.
- Why other approaches were rejected — Mixing major versions risks incompatible generation and older instructions omit the adapter.
- Advantages — One explicit toolchain.
- Disadvantages — Recheck pins on upgrade.
- Trade-offs — Use the matched release over newest standalone CLI.
- Affected files — packages/database/package.json
- Verification method — Check registry, clean install, generate and build.
- Related decisions — DEC-007, DEC-011

## DEC-015 · Installation and transitive fixes

- Decision ID — DEC-015
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Reproduce the selected tooling without known audit findings.
- Context — Strict install resolved 7.10.1 and pg 8.23.1. npm reported four high findings through two CLI dependencies.
- Selected approach — Keep the single root lock, reuse tsx 4.23.16 and override effect under @prisma/config to 3.22.6 and mysql2 under prisma to 3.27.0. Resolve with npm update effect mysql2.
- Alternatives considered — Forced CLI major upgrade or leave vulnerable pins.
- Why this approach was selected — Same-major patched versions resolved both advisories without changing the adapter.
- Why other approaches were rejected — An unmatched CLI breaks version alignment. Plain install retained the vulnerable lock entries.
- Advantages — npm reported zero vulnerabilities after update.
- Disadvantages — Upstream pins are overridden.
- Trade-offs — Retest CLI commands and retire overrides when upstream catches up.
- Affected files — package.json, package-lock.json, apps/server/package.json, packages/database/package.json
- Verification method — npm ls, audit, ci, generate, validate, deploy and status.
- Related decisions — DEC-014

## DEC-016 · Prisma lifecycle and verified transport

- Decision ID — DEC-016
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Use the configured Frankfurt session pooler without exposing credentials to Next.
- Context — Both supplied URLs use port 5432. Default TLS trust rejected the chain.
- Selected approach — Read root settings on demand with Node parseEnv. Verify target and published Supabase CA. Reuse one lazy PrismaPg client with three connections per process. Close on shutdown. Use one short-lived pg client for metadata.
- Alternatives considered — Client per request, transaction pooler and unverified TLS.
- Why this approach was selected — Session mode fits migrations. Bounding pools limits occupied backend sessions. The CA authenticates the server.
- Why other approaches were rejected — Client churn exhausts connections and ignoring certificate failures risks secrets.
- Advantages — Startup and ordinary tests need no credentials.
- Disadvantages — Certificate renewal and pool sizing need attention.
- Trade-offs — One extra preflight connection in exchange for explicit target checks.
- Affected files — packages/database/src/env.ts, client.ts, inspect.ts, supabase-ca.crt, apps/server/src/index.ts
- Verification method — Inspect with strict TLS, run live reads and disconnected API tests.
- Related decisions — DEC-014

## DEC-017 · Catalogue representation

- Decision ID — DEC-017
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Keep source records round-trippable.
- Context — Spice zero is real, names repeat and allergy labels overlap.
- Selected approach — Retain snake_case fields and text keys. Use PostgreSQL Diet enum, text arrays, integer rupees, double precision coordinates and ratings. Restrict parent changes with a foreign key and apply range checks.
- Alternatives considered — UUID keys, name uniqueness, free text diets, normalized allergen join and decimal price.
- Why this approach was selected — Original IDs and array order survive direct comparison. Enum limits categories and integer matches source units.
- Why other approaches were rejected — Name uniqueness loses variants. A join adds writes for a small list. Floating prices invite rounding.
- Advantages — Simple bulk loading and validation.
- Disadvantages — Adding a diet needs migration. Array labels lack a dictionary foreign key.
- Trade-offs — Preserve source fidelity before introducing commerce policy.
- Affected files — packages/database/prisma/schema.prisma and migrations
- Verification method — Validate ranges, menu sizes and full field equality.
- Related decisions — Adopts DEC-003, DEC-014

## DEC-018 · Catalogue indexes

- Decision ID — DEC-018
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Serve anticipated restaurant discovery and menu reads.
- Context — 120 restaurants and 25 dishes per menu make single low-selectivity flags weak filters.
- Selected approach — B-tree on city, is_open, cuisine supports city and open-city searches, including cuisine when all three are specified. B-tree on restaurant_id, veg_type, price supports parent joins, a menu and price ranges within one diet. Primary keys cover ID reads.
- Alternatives considered — Individual flag, rating, preparation, spice, price and cuisine indexes or GIN on allergens.
- Why this approach was selected — Leftmost columns match likely request boundaries. A short menu is cheap to filter.
- Why other approaches were rejected — More indexes add storage and maintenance. GIN helps positive overlap but expected safety filters often exclude matches.
- Advantages — Two compact access paths beyond primary keys.
- Disadvantages — Cross-city and broad price or ranking scans may need more work.
- Trade-offs — Revisit with EXPLAIN and measured queries in commerce phase.
- Affected files — schema.prisma, migration.sql
- Verification method — Inspect actual index definitions and defer workload benchmarks.
- Related decisions — DEC-017

## DEC-019 · Migration and privileges

- Decision ID — DEC-019
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Isolate application writes from managed objects.
- Context — Read-only preflight found no twiggy schema or conflicting names. The supplied postgres role bypasses RLS.
- Selected approach — Generate SQL from empty, add checks and explicit transaction, deploy with Prisma into twiggy. Revoke schema, type and table access from PUBLIC and API roles. Enable RLS on both catalogues without policies.
- Alternatives considered — Public tables, shadow database, automatic schema sync or new credentials.
- Why this approach was selected — Dedicated schema includes migration history. Versioned SQL allows review before hosted writes.
- Why other approaches were rejected — Public exposure and broad changes are unnecessary, creating roles is out of scope.
- Advantages — No changes to managed schemas or Auth.
- Disadvantages — Privileged owner can still see every row.
- Trade-offs — Application authorization remains mandatory. Review a restricted runtime role separately.
- Affected files — prisma.config.ts, prisma/migrations, src/inspect.ts, src/migrate.ts
- Verification method — Check migration status, ownership, RLS, grants, constraints and server queries.
- Related decisions — DEC-007, DEC-016

## DEC-020 · Atomic ingestion and verification

- Decision ID — DEC-020
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Allow repeat runs without destroying edits.
- Context — Remote sequential writes are slow and source text is untrusted.
- Selected approach — Validate entire v1 snapshot with Zod. Read target IDs in a repeatable-read transaction, refuse differences, insert missing parents then batches of 500 children, re-read before commit. Verify separately read-only.
- Alternatives considered — Upsert, truncate, skipDuplicates alone or one call per row.
- Why this approach was selected — Measured createMany counts and field checks distinguish matches from conflicts. Only committed counts are final.
- Why other approaches were rejected — Overwrites hide drift, blind skips conceal altered rows and truncation risks unrelated data.
- Advantages — Retries skip exact matches. Concurrent conflicting writes fail safely.
- Disadvantages — Snapshot changes require review. Full reads consume memory.
- Trade-offs — Small v1 fits in memory. Revisit streaming for larger exports.
- Affected files — packages/database/src/validate-dataset.ts, seed.ts, verify-database.ts, catalogue.ts
- Verification method — Seed twice and compare all scalar fields and ordered arrays including flagged records.
- Related decisions — DEC-017, DEC-019

## DEC-021 · Health and test separation

- Decision ID — DEC-021
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Protect availability and avoid accidental hosted writes.
- Context — The existing process check must remain database independent.
- Selected approach — Inject a probe into createApp. Bound the public SELECT 1 wait, return fixed 200 or 503 JSON. Use isolated fixtures in Vitest and separate live status and read-only verification under test:db.
- Alternatives considered — Ping on startup, expose driver errors or seed during verify.
- Why this approach was selected — An unconfigured backend can still serve process health. Local tests are deterministic.
- Why other approaches were rejected — Blocking startup breaks Phase 1 and raw errors can leak metadata.
- Advantages — Offline builds and safe integration checks.
- Disadvantages — Live checks require explicit commands.
- Trade-offs — Health measures connectivity only. Full integrity requires separate verification.
- Affected files — apps/server/src/app.ts, tests/database.test.ts, package.json
- Verification method — Test both response bodies and run live HTTP and database checks.
- Related decisions — DEC-013, DEC-016

## DEC-022 · Offline Prisma configuration

- Decision ID — DEC-022
- Date — 2026-12-23
- Agent — Codex
- Development phase — 2
- Status — Accepted
- Problem — Keep connection strings out of the checkpoint.
- Context — The initial empty-schema SQL diff used a credential-free loopback placeholder.
- Selected approach — Omit the datasource during normal generation. Accept an operator-provided TWIGGY_OFFLINE_DATASOURCE only when needed for offline tooling. Administrative modes retain the validated configuration.
- Alternatives considered — Keep a hardcoded placeholder or load live credentials during generation.
- Why this approach was selected — The generated client builds without a database URL.
- Why other approaches were rejected — A checked-in URL conflicts with the checkpoint requirement and live secrets are unnecessary for builds.
- Advantages — Credential-independent tests and builds.
- Disadvantages — Offline SQL generation needs an explicit shell setting.
- Trade-offs — Keep ordinary generation simple while preserving an opt-in path for diff tooling.
- Affected files — packages/database/prisma.config.ts, docs/DATABASE.md
- Verification method — Run npm.cmd run verify and read-only db:verify. Do not apply migrations for this checkpoint.
- Related decisions — DEC-016, DEC-019

## DEC-023 · Server authentication dependencies

- Decision ID — DEC-023
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Provide email authentication without handling password storage.
- Context — Verified Node 22.23.2, Express 5 and Supabase email confirmation configuration.
- Selected approach — Select @supabase/supabase-js 2.121.0 for official server Auth calls, express-rate-limit 8.7.6 for bounded requests and cookie 2.0.2 for parsing. Use Express to issue cookies.
- Alternatives considered — Browser local storage, custom password storage and manual cookie parsing.
- Why this approach was selected — Verified getUser calls keep trust server-side and established middleware handles parsing and limits.
- Why other approaches were rejected — Browser-readable token storage increases exposure and password handling duplicates Supabase.
- Advantages — Only the server needs provider configuration.
- Disadvantages — Server round trips and CSRF controls required.
- Trade-offs — Keep MCP bearer validation independent of browser sessions.
- Affected files — apps/server/package.json, package-lock.json
- Verification method — Verify npm peers, provider mocks, protected routes and live settings.
- Related decisions — DEC-007, DEC-021

## DEC-024 · Install server dependencies

- Decision ID — DEC-024
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Reproduce Auth builds
- Context — Server owns the provider client and HTTP parsing.
- Selected approach — Install exact versions from DEC-023 in @twiggy/server with one root lockfile.
- Alternatives considered — Root dependencies or a second web installation.
- Why this approach was selected — Keep each dependency with its consumer.
- Why other approaches were rejected — Neither the browser nor the database uses the SDK.
- Advantages — Predictable resolution.
- Disadvantages — Requires explicit upgrades.
- Trade-offs — Review SDK and transitive updates together.
- Affected files — apps/server/package.json, package-lock.json
- Verification method — npm ls and full verification.
- Related decisions — DEC-023

## DEC-025 · Verified Supabase sessions

- Decision ID — DEC-025
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Avoid storing passwords or trusting user IDs.
- Context — Supabase requires confirmation. Express already handles private requests.
- Selected approach — Server-mediated PKCE signup followed by explicit login, getUser verification and local logout. Store access and refresh in Strict HttpOnly cookies. Refresh on demand with one retry.
- Alternatives considered — Client-managed local storage or decoding JWTs offline without verification.
- Why this approach was selected — Server cookie handling keeps both credentials outside browser JS. Verification checks current provider identity.
- Why other approaches were rejected — Local storage increases script exposure and payload decoding proves nothing.
- Advantages — One verified path and generic signup response.
- Disadvantages — Network dependency and possible refresh races across tabs.
- Trade-offs — Exact Origin checks and same-site HTTPS deployment required. JWT expiry still bounds access after logout.
- Affected files — apps/server/src/auth/provider.ts and routes.ts, apps/web/src/lib/account.ts and account pages
- Verification method — Separate mock provider and refresh tests from owner-performed reload, tab reopen, logout, access denial and return login checks. Track natural expiration separately in K17.
- Related decisions — DEC-007, DEC-023

## DEC-026 · Independent reusable evaluation credentials

- Decision ID — DEC-026
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Support unattended evaluators without sharing user data.
- Context — Identical profiles can belong to different runs.
- Selected approach — Generate a fresh UUID and 32 random bytes with a distinct prefix per call. Store only a unique SHA-256 digest. Commit profile, reference point and token together for 24 hours. Revoke on logout.
- Alternatives considered — Reusable profile IDs, plaintext tokens or single-use credentials.
- Why this approach was selected — High randomness makes digest lookup practical and keeps a database read from directly revealing the bearer.
- Why other approaches were rejected — Shared profiles leak state. Single-use breaks multi-request runs.
- Advantages — Immediate revocation and no mailbox requirement.
- Disadvantages — Stateful lookup and retention work.
- Trade-offs — 24 hours allows extended runs while limiting replay. Separate 120 per minute issuance and 30 per minute auth limits bound abuse locally.
- Affected files — apps/server/src/auth/tokens.ts, store.ts, routes.ts
- Verification method — Issue twice, compare, update, replay and revoke. Simulate expiry.
- Related decisions — DEC-007, DEC-006

## DEC-027 · Common authenticated context

- Decision ID — DEC-027
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Prevent forgery across HTTP and future MCP.
- Context — Browser cookies, registered JWTs and evaluation credentials coexist.
- Selected approach — authenticate defaults to bearer only. Validate one credential via one verifier and attach typed application identity to response locals. Explicit headers take precedence.
- Alternatives considered — Route-specific parsing and fallback from a rejected JWT.
- Why this approach was selected — Keeps ownership checks consistent.
- Why other approaches were rejected — Fallback risks accepting the wrong identity.
- Advantages — One reusable boundary.
- Disadvantages — Every protected request performs verification.
- Trade-offs — Lower complexity at the cost of provider and database calls.
- Affected files — apps/server/src/auth/routes.ts, apps/server/src/app.ts
- Verification method — Reject forged IDs, disabled accounts, invalid credentials and foreign origins.
- Related decisions — DEC-025, DEC-026

## DEC-028 · Restrict runtime and scope SQL transactions

- Decision ID — DEC-028
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — The existing owner bypasses RLS.
- Context — Prisma has no implicit Supabase user context.
- Selected approach — Add a NOLOGIN role in migration and provision login separately. Require restricted RUNTIME_DATABASE_URL and verify each new pool connection. Limit column grants. Use transaction-local subject, owner and digest settings plus explicit query predicates.
- Alternatives considered — Owner connection with query filters alone or session-wide identity.
- Why this approach was selected — RLS also protects queries missing owner filters. Local settings end on commit or rollback.
- Why other approaches were rejected — Privileged sessions bypass policies and persistent settings could expose previous requests.
- Advantages — No owner fallback. Existing catalogue unchanged.
- Disadvantages — More transactions and separate credential management.
- Trade-offs — A trusted backend must control SQL. A compromised login can set context itself.
- Affected files — packages/database/src/client.ts, env.ts, catalogue.ts, identity migration, apps/server/src/auth/store.ts
- Verification method — Check effective grants, two owners and same-PID reuse with scripts/verify-runtime.mjs.
- Related decisions — DEC-016, DEC-019, DEC-027

## DEC-029 · Identity and profile model

- Decision ID — DEC-029
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Keep user preferences distinct from dish classifications.
- Context — The UI needs one default address. Evaluators supply no street or coordinates and 39 budgets are missing.
- Selected approach — Separate Preference enum and strict shared validators. One profile and one default address keyed by user UUID. Use INR 500 for omitted evaluation budget and simulated city means. Normalize known aliases and reject unknown allergens.
- Alternatives considered — Reuse dish enum, silently drop unfamiliar allergens, random positions or multiple address records.
- Why this approach was selected — Jain needs an extra flag and eggetarian can eat multiple dish types. Means are reproducible.
- Why other approaches were rejected — Dropping allergy information loses safety constraints. Random locations make ETA checks unstable.
- Advantages — Simple foreign keys and deterministic tests.
- Disadvantages — Adding more addresses will need migration.
- Trade-offs — Reject unsupported allergies until supported. Simulation cannot represent an actual doorstep.
- Affected files — packages/shared/src/identity.ts, packages/database/prisma/schema.prisma, apps/server/src/auth/tokens.ts
- Verification method — Check all preferences, aliases, field bounds and simulated addresses.
- Related decisions — DEC-017, DEC-026

## DEC-030 · Concurrent mapping and verification

- Decision ID — DEC-030
- Date — 2026-12-23
- Agent — Codex
- Development phase — 3
- Status — Accepted
- Problem — Avoid duplicate profiles and false evidence from mocks.
- Context — First requests can overlap and live accounts need a human confirmation.
- Selected approach — Use transaction advisory locks keyed by subject on mapping and owner on edits, plus unique subject. Run isolated provider, repository and browser simulations, rollback SQL tests and a separate live evaluation script.
- Alternatives considered — Unserialized lookup then insert or live signup in CI.
- Why this approach was selected — Locks serialize one owner and tests exercise real policies without mailing third parties.
- Why other approaches were rejected — Racing inserts can fail and CI mail flows need credentials.
- Advantages — Repeatable offline suite with distinct integration evidence.
- Disadvantages — Extra SQL round trips and manual mailbox check.
- Trade-offs — Live evaluation fixtures remain revoked until approved cleanup.
- Affected files — apps/server/src/auth/store.ts, tests/identity.test.ts, scripts/verify-runtime.mjs, scripts/verify-identity.ps1
- Verification method — Run npm verification, test:runtime and PowerShell check separately.
- Related decisions — DEC-013, DEC-028

## DEC-031 · Commerce service and dependencies

- Decision ID — DEC-031
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Keep future transports consistent.
- Context — Express and later MCP need identical safety checks.
- Selected approach — A private TypeScript ESM workspace accepts trusted profiles and validated filters. Reuse shared contracts and database access.
- Alternatives considered — Controller logic or an external search server.
- Why this approach was selected — A small service can be tested without a network.
- Why other approaches were rejected — Separate controllers drift and external services add operations for 3,000 items.
- Advantages — No third-party installation. npm install --offline --ignore-scripts linked @twiggy/commerce 0.1.0 locally.
- Disadvantages — Dependent workspaces need a rebuild.
- Trade-offs — Root scripts compile dependencies in order.
- Affected files — packages/commerce, packages/shared/src/commerce.ts, apps/server/src/commerce.ts, package.json and package-lock.json
- Verification method — Run typecheck, tests and production builds.
- Related decisions — DEC-008, DEC-011, DEC-027

## DEC-032 · Catalogue read boundary

- Decision ID — DEC-032
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Runtime initially cannot select any catalogue rows.
- Context — Hosted inspection found enabled RLS, no policies and two indexes per table.
- Selected approach — Add column SELECT grants only to twiggy_runtime. Restaurant policy checks active owner profile city, dishes inherit visible restaurants. Exclude descriptions from grants, Prisma and response schemas.
- Alternatives considered — Use owner login or table-wide access.
- Why this approach was selected — Restricts projection and prevents missing city filters from exposing other locations.
- Why other approaches were rejected — Owner bypasses RLS and broad projections include hostile data.
- Advantages — No new tables, credentials or catalogue edits.
- Disadvantages — Policies require owner context and profile lookups.
- Trade-offs — Trust only parameterized transaction-local scope. Text remains untrusted.
- Affected files — 20261224000100_catalogue_reads/migration.sql, packages/commerce/src/repository.ts, scripts/verify-runtime.mjs
- Verification method — Test city visibility, description denial and pooled reuse.
- Related decisions — DEC-019, DEC-028

## DEC-033 · Search plan and stable ordering

- Decision ID — DEC-033
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Filter before counting while preserving duplicate names.
- Context — The city and restaurant indexes already bound the fixture.
- Selected approach — Nested Prisma selects push IDs, city, open state, rating, diet, exclusions, spice and price to PostgreSQL. Match normalized substrings in memory. Derive alphabetical cuisines only from matching restaurants. Rank exact then prefix then substring. Sort ties by original ID and page last.
- Alternatives considered — Early SQL pagination, N+1 reads or embeddings.
- Why this approach was selected — An early page may lose eligible rows after travel checks.
- Why other approaches were rejected — Extra queries increase latency and vector search cannot enforce hard restrictions.
- Advantages — Accurate counts and predictable pages.
- Disadvantages — Application memory grows with the city.
- Trade-offs — Revisit query plans beyond the current 500 dishes per city.
- Affected files — packages/commerce/src/index.ts and repository.ts
- Verification method — Compare source counts, IDs, pagination and tied prices.
- Related decisions — DEC-018, DEC-031

## DEC-034 · Eligibility and availability

- Decision ID — DEC-034
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — A cheap unsafe dish must not qualify a restaurant.
- Context — Profiles and queries can disagree. The fixture includes closed venues and zero spice.
- Selected approach — Intersect diets, union normalized exclusions, and require one dish to pass every filter. Use inclusive 0 to 5 spice. Use is_open as authority and preserve hours for information. Closed menus always mark items unavailable.
- Alternatives considered — Separate existence checks or system clock checks.
- Why this approach was selected — Each summary can be traced to eligible items and runs are repeatable.
- Why other approaches were rejected — Different dishes can satisfy split checks. Local time changes outcomes.
- Advantages — Direct lookups share safety restrictions.
- Disadvantages — No time-based scheduling or allergy guarantees.
- Trade-offs — Permit informational closed results without suggesting orderability.
- Affected files — packages/commerce/src/policy.ts and index.ts, packages/shared/src/identity.ts
- Verification method — Run four diet and seven allergen cases, hostile fixtures and R013.
- Related decisions — DEC-029, DEC-033

## DEC-035 · Straight-line travel and ETA

- Decision ID — DEC-035
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Filter by delivery minutes without road data.
- Context — Preparation is supplied, travel speed is unspecified.
- Selected approach — Use clamped Haversine with 6371 km radius from selected coordinates. Round travel minutes up at configurable 20 km/h, add prep, show fastest matching restaurant ETA.
- Alternatives considered — Paid routing or rounding distances before filtering.
- Why this approach was selected — A deterministic city-speed assumption supports boundary testing.
- Why other approaches were rejected — External maps change results and early rounding can change eligibility.
- Advantages — No service dependencies.
- Disadvantages — Straight lines omit roads and traffic.
- Trade-offs — The fastest dish may differ from the cheapest. Future multi-item estimates can pass the longest preparation.
- Affected files — packages/commerce/src/policy.ts and index.ts
- Verification method — Test antipodes, tiny distances, 4 km and a 30 minute cutoff.
- Related decisions — DEC-029, DEC-034

## DEC-036 · Estimated INR totals

- Decision ID — DEC-036
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Distinguish item price and payable limits.
- Context — The brief sets no fees. Data uses whole rupees.
- Selected approach — Use checked integer rupees for quantity subtotal and totals. Zero baseline with an optional fee per started kilometre. maxTotal replaces the stored budget and maxPrice remains independent.
- Alternatives considered — Mandatory surcharges or treating price caps as budget overrides.
- Why this approach was selected — A free baseline keeps valid example budgets feasible.
- Why other approaches were rejected — Arbitrary charges change feasibility. Ignoring fees violates explicit caps.
- Advantages — Exact arithmetic without invented taxes.
- Disadvantages — Fractional charges need a future minor-unit conversion.
- Trade-offs — Explicit policy injection avoids client changes to fees.
- Affected files — packages/commerce/src/policy.ts, packages/shared/src/commerce.ts
- Verification method — Check exact totals with and without fees, quantity and overflow.
- Related decisions — DEC-034, DEC-035

## DEC-037 · Independent live comparison

- Decision ID — DEC-037
- Date — 2026-12-24
- Agent — Codex
- Development phase — 4
- Status — Accepted
- Problem — Mock success cannot establish real grants or data quality.
- Context — Real evaluation tokens support revocation.
- Selected approach — Read original JSON in PowerShell and independently compute allowed IDs and counts for seven profiles. Revoke in finally. Use rollback fixtures for SQL checks.
- Alternatives considered — Call the same eligibility code in the oracle or exercise registered accounts.
- Why this approach was selected — An independent filter can expose projection and ranking errors.
- Why other approaches were rejected — Shared code repeats bugs and personal accounts would introduce unwanted edits.
- Advantages — Covers all six cities and eight hostile rows.
- Disadvantages — Repeated API calls and revoked records remain.
- Trade-offs — Compare first 50 IDs plus full counts and summaries, with selected direct lookups.
- Affected files — scripts/verify-commerce.ps1, scripts/verify-runtime.mjs, tests/commerce.test.ts
- Verification method — Run both scripts separately from offline tests.
- Related decisions — DEC-030, DEC-032

## DEC-038 · Persistent single-restaurant cart model

- Decision ID — DEC-038
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Store active user carts safely while preventing mixed-restaurant checkout ambiguity.
- Context — Each order targets one restaurant and evaluates one combined delivery fee and ETA. Multiple dishes can share identical display names inside a menu.
- Selected approach — Add `carts` and `cart_items` inside `twiggy` with `UNIQUE (user_id)` on `carts`, `UNIQUE (cart_id, dish_id)` on `cart_items`, nullable `restaurant_id` cleared when empty, and `ON DELETE RESTRICT ON UPDATE RESTRICT` foreign keys to original catalogue IDs.
- Alternatives considered — Multi-restaurant carts, ephemeral in-memory carts, JSON blob columns or merging items by dish name.
- Why this approach was selected — Relational uniqueness and foreign keys enforce invariants directly, preserve distinct IDs for same-name dishes and keep cart state persistent across restarts and transports.
- Why other approaches were rejected — Multi-restaurant carts complicate fees, ETAs and checkout failure handling; memory loses carts on restart; JSON blobs lose foreign-key integrity; name merges lose distinct records.
- Advantages — Strong relational invariants and simple Phase 5B preview binding.
- Disadvantages — Users must explicitly clear the cart before switching restaurants.
- Trade-offs — Return HTTP `409 CART_RESTAURANT_CONFLICT` with safe restaurant metadata instead of silently discarding items.
- Affected files — packages/database/prisma/schema.prisma, packages/database/prisma/migrations/20261224000200_carts/migration.sql, docs/CART.md
- Verification method — Unit tests, Scenario B/G in scripts/verify-cart.ps1 and live RLS checks.
- Related decisions — DEC-017, DEC-031, DEC-036

## DEC-039 · Per-dish quantity limit and integer pricing

- Decision ID — DEC-039
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Support multi-serving orders (including the ten-serving intent) without permitting overflow, fractional quantities or forged prices.
- Context — Catalogue unit prices are non-negative integer rupees. Client payloads must not control prices, totals or approvals.
- Selected approach — Enforce `MAX_CART_ITEM_QUANTITY = 50` in both Zod and PostgreSQL `CHECK (quantity BETWEEN 1 AND 50)`. Never store dish prices on `cart_items`; recompute subtotals, single delivery fee and totals server-side using checked integer math from `policy.ts`.
- Alternatives considered — Unlimited quantities, storing cached prices on cart items or using floating-point currency.
- Why this approach was selected — Fifty servings covers ten-serving and group orders with ample headroom while capping abuse and overflow. Authoritative catalogue lookups guarantee current prices.
- Why other approaches were rejected — Cached cart prices drift from catalogue updates; floats invite rounding bugs; unbounded counts risk integer overflow.
- Advantages — Zero stale price drift and deterministic whole-INR arithmetic.
- Disadvantages — Very large catering orders above 50 of a single dish require separate support.
- Trade-offs — Strict integer rupees remain consistent with Phase 4 until fractional fees are introduced.
- Affected files — packages/shared/src/cart.ts, packages/commerce/src/cart/validation.ts, packages/commerce/src/cart/pricing.ts, migration.sql
- Verification method — Quantity boundary, overflow, forged-price rejection and single-delivery-fee unit tests.
- Related decisions — DEC-017, DEC-036

## DEC-040 · Separate cart safety validation from search preferences

- Decision ID — DEC-040
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Phase 4 search treats the profile budget as a hard item filter, whereas cart management needs soft default-budget warnings, hard explicit order budgets and persistent session narrowing.
- Context — Group orders legitimately exceed a user's default single-meal budget (e.g., Scenario A: 2 × ₹272 = ₹544 > ₹500). Extra session restrictions must persist without mutating permanent profiles.
- Selected approach — Reuse `compatible()`, `distance()`, `estimate()`, `price()` and allergen alias normalization inside `packages/commerce/src/cart/`. Persist `explicit_budget`, `extra_allergens` and `extra_diet` on `carts`. Exceeding `profile.budget` emits a warning and flag; exceeding `explicit_budget` rejects with HTTP `422 EXPLICIT_BUDGET_EXCEEDED`. Trigger `requiresHighValueApproval` strictly above INR 2,000.
- Alternatives considered — Reusing search `eligibility()` unchanged, mutating `user_profiles` on cart requests or dropping extra restrictions on clear.
- Why this approach was selected — Separates hard safety constraints from soft spending preferences while keeping session-level safety narrowing durable across turns and clearing.
- Why other approaches were rejected — Unchanged search `eligibility()` would block legitimate 2-serving orders; mutating `user_profiles` silently alters user preferences; dropping restrictions weakens safety.
- Advantages — Exact reuse of core policy primitives with clean cart semantics.
- Disadvantages — Cart rows carry three additional nullable/defaulted restriction columns.
- Trade-offs — Session-level explicit budgets cannot be silently raised; clearing items retains active safety restrictions.
- Affected files — packages/commerce/src/cart/validation.ts, packages/commerce/src/cart/pricing.ts, packages/commerce/src/cart/service.ts
- Verification method — Tests for default budget warning, explicit budget rejection, ₹2,000 vs ₹2,001 boundary, all diets/allergens and Scenario A/C/D/E.
- Related decisions — DEC-034, DEC-035, DEC-036

## DEC-041 · Concurrent preparation ETA assumption

- Decision ID — DEC-041
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Estimate delivery time for a multi-item single-restaurant cart without road routing.
- Context — Each dish has `prep_minutes`; travel time depends only on restaurant-to-delivery distance.
- Selected approach — Reuse `estimate(distanceKm, maxPrepMinutes, speedKmh)` where `maxPrepMinutes` is the maximum preparation time across all cart items, adding distance-based travel time once. Empty carts return `etaMinutes: null`.
- Alternatives considered — Summing preparation times across dishes or multiplying travel time per item.
- Why this approach was selected — One kitchen prepares dishes in parallel and one courier delivers the whole cart once.
- Why other approaches were rejected — Multiplying travel time is physically incorrect; summing prep times overestimates parallel kitchen orders.
- Advantages — Reuses Phase 4 formula identically and remains deterministic.
- Disadvantages — Does not model extreme batch congestion for large orders.
- Trade-offs — Clearly documented simulation matching DEC-035.
- Affected files — packages/commerce/src/cart/pricing.ts
- Verification method — Multi-item ETA test confirming `max(prep) + travel` with two distinct prep times.
- Related decisions — DEC-035

## DEC-042 · Cart versioning, advisory locking and deferred idempotency table

- Decision ID — DEC-042
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Prevent lost updates, duplicate carts, race conditions on restaurant assignment and stale overwrites while keeping the Phase 5A schema to two tables (`carts`, `cart_items`).
- Context — Supabase pooling and multi-instance deployments prohibit relying on process-local locks.
- Selected approach — Start new carts at `version = 0` and increment by 1 on every material mutation (never on reads, failed mutations, no-ops or repeated empty clears). Serialize per-owner mutations inside PostgreSQL transactions using `pg_advisory_xact_lock(hashtextextended(owner, 2))` (distinct from auth 0 and profile 1), unique constraints and up to 3 retries on `P2034`/`40001`/`40P01`. Support optional `expectedVersion` returning HTTP `409 CART_VERSION_CONFLICT`. Defer durable `Idempotency-Key` storage to Phase 5B.
- Alternatives considered — Process-local mutexes, optimistic locking alone without creation lock, or adding a third `cart_idempotency_keys` table in Phase 5A.
- Why this approach was selected — PostgreSQL advisory transaction locks prevent duplicate first-cart creation races across pooled connections and processes, while keeping Phase 5A strictly to the two authorized tables.
- Why other approaches were rejected — Process-local locks fail horizontally; pure optimistic retries fail when the cart row does not yet exist; adding an extra table exceeds Phase 5A's two-table scope.
- Advantages — Exact serialization per user without blocking other users, and clean Phase 5B binding to `(cart.id, cart.version)`.
- Disadvantages — Retrying `POST /api/cart/items` without `expectedVersion` after a lost network response could increment twice until Phase 5B adds durable idempotency keys.
- Trade-offs — `expectedVersion` covers stale-write safety now; full HTTP `Idempotency-Key` replay lands with Phase 5B checkout records.
- Affected files — packages/commerce/src/cart/repository.ts, packages/commerce/src/cart/service.ts, apps/server/src/cart.ts
- Verification method — Simultaneous adds, simultaneous conflicting restaurant race and stale-version tests in both Vitest and scripts/verify-cart.ps1 Scenario K.
- Related decisions — DEC-028, DEC-030

## DEC-043 · Cart RLS, least-privilege grants and stale cross-city handling

- Decision ID — DEC-043
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Isolate cart reads and mutations per owner while preserving existing city-scoped catalogue RLS and allowing users to clean up carts after profile city changes.
- Context — Changing a user's city hides their previous city's restaurants and dishes under `local_restaurants` / `local_dishes`. Joining `cart_items` to `dishes` via an inner join would break `GET /api/cart` and block item removal.
- Selected approach — Grant `twiggy_runtime` least-privilege column updates on `carts` (no `DELETE`, immutable `id`, `user_id`, `created_at`) and full item operations on `cart_items` (immutable `id`, `cart_id`, `dish_id`, `created_at`). Scope all policies to `twiggy.owner`. Read `carts`/`cart_items` separately from `restaurants`/`dishes`, flagging RLS-hidden items as `ITEM_UNAVAILABLE` (`eligible: false`, `checkoutEligible: false`) while keeping `DELETE` and clear functional. Extend `checkRole` in `client.ts` to verify RLS on all 6 tables.
- Alternatives considered — Bypassing catalogue RLS for cart joins, granting `DELETE` on `carts` or silently deleting stale items.
- Why this approach was selected — Preserves zero-trust RLS isolation without losing user visibility or crashing on city changes.
- Why other approaches were rejected — Bypassing RLS weakens database guarantees; deleting carts breaks monotonic versioning; silent deletion surprises users and hides safety changes.
- Advantages — Safe recovery from any profile or catalogue change.
- Disadvantages — One extra query per hydration instead of a single inner join.
- Trade-offs — Explicit `ITEM_UNAVAILABLE` markers keep UI and future MCP tools transparent.
- Affected files — migration.sql, packages/database/src/client.ts, packages/commerce/src/cart/repository.ts, packages/commerce/src/cart/pricing.ts, scripts/verify-runtime.mjs
- Verification method — Extended scripts/verify-runtime.mjs checks grants, cross-owner SELECT/INSERT/UPDATE/DELETE denials and clean pooled reuse; unit test simulates city-scoped RLS hiding.
- Related decisions — DEC-028, DEC-032

## DEC-044 · Atomic replacement semantics and error contract

- Decision ID — DEC-044
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Future conversational flows ("swap the paneer for something less spicy") need safe partial or full item replacement without risking a lost item if validation fails.
- Context — Separate remove-then-add HTTP calls leave the cart mutated if the replacement fails.
- Selected approach — Implement `POST /api/cart/items/:dishId/replace` inside a single locked transaction. Default `quantity` to existing servings; reject `quantity > existing`; merge into an existing replacement line if present; reject cross-restaurant replacement with `409 CART_RESTAURANT_CONFLICT`; treat replacing a dish with itself as a validated no-op unless active restrictions tightened; increment `version` exactly once on success. Add optional `details` field to `apiErrorSchema` for structured conflict metadata.
- Alternatives considered — Client-side delete+add orchestration or auto-switching restaurants on full replacement.
- Why this approach was selected — Guarantees all-or-nothing atomicity and predictable versioning.
- Why other approaches were rejected — Two-step calls corrupt carts on failure; auto-switching violates single-restaurant confirmation expectations.
- Advantages — Direct mapping for future replacement tools.
- Disadvantages — Slightly richer service logic for merge + partial cases.
- Trade-offs — Cross-restaurant swaps require an explicit clear and re-add.
- Affected files — packages/commerce/src/cart/service.ts, packages/shared/src/index.ts, apps/server/src/cart.ts
- Verification method — Full, partial, merge, self-replacement, ineligible, missing and cross-restaurant tests in Vitest and Scenario H in scripts/verify-cart.ps1.
- Related decisions — DEC-038, DEC-042

## DEC-045 · No new third-party dependencies for Phase 5A

- Decision ID — DEC-045
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Implement persistent cart APIs and safety validation with minimal surface area.
- Context — Existing workspace already provides Zod 4.6.7, Prisma 7.10.1, Express 5.3.0, Vitest 5.1.2 and Supertest 7.3.2.
- Selected approach — Add zero new npm dependencies. Enable `DELETE` in Express CORS `methods` alongside existing `GET`, `PATCH`, `POST`.
- Alternatives considered — Installing external state-machine, lock or currency libraries.
- Why this approach was selected — Existing checked integer helpers, PostgreSQL transactions and strict Zod schemas cover every Phase 5A requirement natively.
- Why other approaches were rejected — Extra dependencies add supply-chain and maintenance overhead without benefit.
- Advantages — Zero lockfile churn and zero new vulnerability exposure.
- Disadvantages — None identified for Phase 5A.
- Trade-offs — Revisit minor-unit money libraries only if fractional taxes or fees are introduced.
- Affected files — apps/server/src/app.ts, packages/commerce/src/cart/
- Verification method — Existing `npm.cmd run verify` and clean workspace builds.
- Related decisions — DEC-009, DEC-031

## DEC-046 · Scope of checkoutEligible flag

- Decision ID — DEC-046
- Date — 2026-12-24
- Agent — Antigravity
- Development phase — 5A
- Status — Accepted
- Problem — Prevent downstream UI, MCP tools or AI agents from misinterpreting `checkoutEligible: true` as permission to place an order.
- Context — Phase 5A validates cart readiness only; order previews, expiring single-use confirmations, durable idempotency and high-value approval evidence belong to Phase 5B.
- Selected approach — Define `checkoutEligible` strictly as eligibility to proceed to checkout preview (non-empty, complete profile, open city-matched restaurant, all items eligible and within explicit order budget). Never use it as order-placement authorization.
- Alternatives considered — Omitting the flag or overloading it to imply pre-approval.
- Why this approach was selected — Clearly communicates cart readiness to UI and future preview tools while preserving a hard server-side authorization boundary in Phase 5B.
- Why other approaches were rejected — Overloading readiness with approval would violate M3/M5 confirmation requirements and enable unauthorized purchases.
- Advantages — Unambiguous contract between Phase 5A and Phase 5B.
- Disadvantages — Callers must still invoke preview and collect explicit consent before placement.
- Trade-offs — Explicit multi-step checkout protects users from unintended or injected orders.
- Affected files — docs/CART.md, docs/FLOW.md, docs/HANDOFF.md, packages/commerce/src/cart/pricing.ts
- Verification method — Code review and contract documentation check; enforce in Phase 5B placement tests.
- Related decisions — DEC-005, DEC-040

## DEC-047 · Serialize profile, cart and checkout

- Decision ID — DEC-047
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — A cart could use a stale middleware profile or mix a version with different lines.
- Context — Antigravity serialized cart mutations on lock 2 and profile changes on 1. Reads could span commits.
- Selected approach — Take 1 then 2 per owner under READ COMMITTED and reload the profile inside that transaction. Share the transaction adapter across checkout and cart. Check restaurant membership and every proposed line, including unrecognized stored exclusions.
- Alternatives considered — Separate reads, nested transactions, version alone.
- Why this approach was selected — Readers see completed preceding writes and the same safety checks apply throughout.
- Why other approaches were rejected — Cart versions cannot detect profile changes. Separate commits can leave partial results.
- Advantages — An ordered wait protects safety decisions and prevents reversed lock ordering.
- Disadvantages — Reads for one owner may queue.
- Trade-offs — Keep stale reductions and removals available for recovery. Reject incompatible additions or substitutions before writing.
- Affected files — packages/commerce/src/cart and checkout/transaction.ts
- Verification method — Run cart races, profile changes, mixed restaurant and exclusion fixtures.
- Related decisions — DEC-040, DEC-042, DEC-044

## DEC-048 · Bind short-lived previews to current state

- Decision ID — DEC-048
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — Old approvals can refer to stale prices, destinations or restrictions.
- Context — Cart eligibility only permits a review.
- Selected approach — Generate 32 random bytes with Node crypto and store only SHA-256. Bind owner, cart and version, validated summary, restrictions and profile and address digests including revisions. A newer preview invalidates earlier ones. Default lifetime is five minutes.
- Alternatives considered — Signed standalone tokens, multiple active previews, permanent IDs.
- Why this approach was selected — Server state permits replacement, revocation and one successful use.
- Why other approaches were rejected — A standalone token still requires a spent register. Long windows increase stale review risk.
- Advantages — A short configurable window and exact deadline keep approval tied to displayed terms.
- Disadvantages — A second tab may invalidate the first. Even an incidental profile edit can require review.
- Trade-offs — Minimize private data in previews at the cost of conservative rechecks.
- Affected files — packages/shared/src/checkout.ts and packages/commerce/src/checkout/preview.ts and service.ts
- Verification method — Exercise exact deadline, changed inputs, concurrent previews, hidden owners and invalidation.
- Related decisions — DEC-046, DEC-047

## DEC-049 · Host consent and separate high-value challenge

- Decision ID — DEC-049
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — An agent can fabricate an approval flag.
- Context — Ordinary external placement must accept the current confirmation alone. Totals above INR 2000 need an extra action.
- Selected approach — Treat ordinary submission as host-asserted consent. For higher totals, confirm once then require a separate random challenge, exact total and fresh matching Supabase login from a registered cookie session. Complete provider calls before opening the transaction.
- Alternatives considered — Model Boolean, duplicate placement calls, compulsory extra ordinary endpoint.
- Why this approach was selected — The challenge is per preview, owner and deadline. Trusted account verification provides independent evidence of credential control.
- Why other approaches were rejected — Retries cannot supply human intent. An extra ordinary endpoint breaks the required contract.
- Advantages — No evaluation bypass and no new credentials retained.
- Disadvantages — External bearer-only high-value purchases remain blocked.
- Trade-offs — Future trusted UI must display the current summary and gather real consent. Server cannot attest to a click.
- Affected files — apps/server/src/orders.ts and packages/commerce/src/checkout/service.ts
- Verification method — Test 1999, 2000, 2001 and 2176, proof binding and replay, mock the provider, exercise live evaluation denial.
- Related decisions — DEC-046, DEC-048

## DEC-050 · Durable replay and retention for K21

- Decision ID — DEC-050
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — Lost responses could double an ADD.
- Context — Clients can already use expectedVersion. Optional keys preserve compatibility.
- Selected approach — Store a unique owner, operation and key digest with a canonical payload fingerprint and parsed success in the mutation transaction. Check before version and consumption. Expire replay after configurable 86400 seconds and refuse reuse of expired keys.
- Alternatives considered — An in-memory cache, a required key or deleting expired rows immediately.
- Why this approach was selected — Database results survive restarts and serialize under the same lock.
- Why other approaches were rejected — Memory loses retries across processes. Removing keys can replay old ADD actions.
- Advantages — No raw credentials in replay and no new service dependency.
- Disadvantages — Expired results occupy storage until a retention job is separately approved.
- Trade-offs — Unkeyed ADD still needs expectedVersion to protect lost responses.
- Affected files — packages/commerce/src/checkout/transaction.ts, cart/service.ts and apps/server/src/cart.ts
- Verification method — Concurrent ADD, changed input, new service instance, alternate process, scoped operations and expired-key tests.
- Related decisions — DEC-042, DEC-047

## DEC-051 · One atomic purchase with frozen receipts

- Decision ID — DEC-051
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — A failed placement could consume a preview, partially clear a cart or leave duplicate purchases.
- Context — The catalogue can change after checkout.
- Selected approach — Conditionally consume, create a purchase with private address, immutable original prices, line metadata and one PLACED event, clear items, reset order-specific rules and save optional replay in the same transaction. Retain cart identity, increment version once.
- Alternatives considered — Multiple commits or reconstructing history from live joins.
- Why this approach was selected — Any exception rolls back all operations. The insert policy checks consumption before purchase.
- Why other approaches were rejected — Partial commits need compensation. Prices and names can drift.
- Advantages — Receipt totals and dietary information survive catalogue changes.
- Disadvantages — Copies address and item data under owner RLS.
- Trade-offs — Store only the needed destination and display a limited projection. Clear temporary restrictions only after success.
- Affected files — packages/commerce/src/checkout/service.ts and packages/database/prisma/schema.prisma
- Verification method — Inject errors after order, lines, event, clearing and replay. Compare receipt after fixture changes.
- Related decisions — DEC-041, DEC-048, DEC-050

## DEC-052 · Database enforcement and isolated verification

- Decision ID — DEC-052
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — Application mistakes must not grant cross-owner access or duplicate orders.
- Context — The hosted runtime has no table ownership or RLS bypass.
- Selected approach — Add five protected tables. Use unique preview and cart-version keys, composite purchase reference, numeric checks, parent ownership and preview-only column updates. Use existing Prisma, pg, Node, Vitest, Supertest and Supabase libraries.
- Alternatives considered — Service role, application-only checks or an external queue.
- Why this approach was selected — Database constraints protect even concurrent application instances and require no added packages.
- Why other approaches were rejected — A broad role weakens isolation and a queue introduces a second commit boundary.
- Advantages — Rollback-only runtime fixtures can verify privileges without changing real orders.
- Disadvantages — New lifecycle transitions will require reviewed grants. The trusted backend sets the local identity.
- Trade-offs — The database enforces structural constraints. Provider verification and human interaction remain application and host responsibilities.
- Affected files — packages/database/prisma/migrations/20261224000300_checkout, packages/database/src/client.ts, scripts/runtime-checkout.mjs, tests/checkout.test.ts
- Verification method — Check restricted role, denied SQL states, pooled cleanup and duplicate uniqueness. Compare live synthetic row counts.
- Related decisions — DEC-043, DEC-049, DEC-051

## DEC-053 · Require an external approval design in Phase 6

- Decision ID — DEC-053
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5B
- Status — Accepted
- Problem — A bearer-only MCP host cannot complete the registered high-value challenge.
- Context — The owner verified that ordinary placement at INR 2176 is denied. This supplies no positive evidence of additional human approval.
- Selected approach — Make compatible external approval a Phase 6 design and test requirement. Leave the protocol open. Preserve ordinary preview_order and place_order and require a separate trusted action bound to the owner, preview, amount and expiry for high totals.
- Alternatives considered — Send credentials through a tool, interpret repeated calls as approval or exempt evaluation identities.
- Why this approach was selected — The current backend can keep blocking unsupported purchases while external hosts retain ordinary checkout.
- Why other approaches were rejected — Credentials must stay outside model inputs. A retry or evaluator exception supplies no independent consent.
- Advantages — Defines what integration tests must demonstrate before supporting high-value external placement.
- Disadvantages — External bearer-only clients remain unable to complete the extra step today.
- Trade-offs — Integration requires a trusted user interaction and a safe way to resume the same preview.
- Affected files — docs/CHECKOUT.md, docs/DEVELOPMENT_PLAN.md and docs/SECURITY.md
- Verification method — Phase 6 must test a real host, stale or foreign previews, duplicate attempts, compatibility and safe refusal without proof. No transport implemented in Phase 5B.
- Related decisions — DEC-049, DEC-052

## DEC-054 · Explicit order state machine and cancellation policy

- Decision ID — DEC-054
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — Advance orders deterministically through required stages while preventing illegal, backward, skipped, duplicate or late-stage cancellation changes.
- Context — Requirements specify `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` plus `cancel_order`. Phase 5B already defines the `OrderStatus` enum including `CANCELLED`.
- Selected approach — Enforce strictly linear progression via `simulator`, and allow `user` cancellation only from `PLACED` (`seq = 2`) or `ACCEPTED` (`seq = 3`). Return `409 ORDER_NOT_CANCELLABLE` during `PREPARING`/`OUT_FOR_DELIVERY`, `409 ORDER_ALREADY_DELIVERED` after delivery, and `409 ORDER_ALREADY_CANCELLED` on unkeyed repeat cancellation (while keyed retries replay the stored `200`). Enforce rules in both `state-machine.ts` and PostgreSQL constraints + `BEFORE UPDATE` trigger `twiggy.enforce_order_update()`.
- Alternatives considered — Allowing cancellation during preparation, returning `200` on unkeyed repeated cancellation, or enforcing transitions only in TypeScript.
- Why this approach was selected — Matches the realistic kitchen-start cutoff and existing Phase 5B 409/idempotency convention (`CONFIRMATION_ALREADY_USED`), while PostgreSQL prevents illegal mutations from any code path.
- Why other approaches were rejected — Cancelling mid-cooking confuses users; unkeyed 200 hides duplicate-request races; app-only checks cannot guard raw SQL or concurrent bugs.
- Advantages — Unambiguous legal transitions and database-enforced invariants.
- Disadvantages — Users cannot cancel once `PREPARING` starts (no refund simulation invented).
- Trade-offs — Strict error codes (`ORDER_NOT_CANCELLABLE`, `ORDER_ALREADY_CANCELLED`, `ORDER_ALREADY_DELIVERED`) let future MCP tools explain why cleanly.
- Affected files — packages/commerce/src/lifecycle/state-machine.ts, packages/database/prisma/migrations/20261224000400_order_lifecycle/migration.sql, docs/ORDER_LIFECYCLE.md
- Verification method — Exhaustive `6 × 6 × 3` state-machine test matrix, cancel tests across all 6 statuses, hosted trigger/RLS denial checks and live `scripts/verify-order-lifecycle.ps1`.
- Related decisions — DEC-051, DEC-052

## DEC-055 · Separate immutable purchase receipt from live tracking

- Decision ID — DEC-055
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — Phase 5B's `GET /api/orders/:orderId` and `verify-checkout.mjs` assert exact deep equality with the initial `PLACED` receipt (`receiptSchema` fixes `status: "PLACED"`), while users need live status, timeline and history.
- Context — Modifying `GET /api/orders/:orderId` to return live status or extra fields would break Phase 5B contracts and `checkout.test.ts:199`.
- Selected approach — Keep `POST /api/orders` and `GET /api/orders/:orderId` as the exact immutable purchase receipt (`receiptSchema`, `status: "PLACED"`). Expose live tracking at `GET /api/orders/:orderId/tracking` (`orderTrackingSchema`), paginated history at `GET /api/orders` (`orderHistoryResponseSchema`), and cancellation at `POST /api/orders/:orderId/cancel`. Keep PostgreSQL defaults on new `order_events` metadata columns so Phase 5B's `checkout/service.ts` insert and `tests/checkout.test.ts:187` stay intact.
- Alternatives considered — Mutating `receiptSchema` and `GET /api/orders/:orderId` to return live status, breaking Phase 5B tests.
- Why this approach was selected — Preserves 100% backward compatibility with all 236 Phase 5B tests while providing complete live lifecycle APIs cleanly.
- Why other approaches were rejected — Changing the frozen receipt contract violates the prompt's mandate to preserve existing behavior and blurs purchase-time snapshot vs live state.
- Advantages — Clear semantic split between financial receipt and delivery status.
- Disadvantages — Clients wanting live status must call `/tracking` or `GET /api/orders`.
- Trade-offs — One additional route in exchange for zero breaking changes and clean MCP `track_order` mapping.
- Affected files — packages/shared/src/lifecycle.ts, apps/server/src/orders.ts, packages/commerce/src/lifecycle/service.ts
- Verification method — All 236 existing tests pass unchanged; `tests/order-lifecycle.test.ts` and `scripts/verify-order-lifecycle.ps1` verify receipt immutability after `DELIVERED`.
- Related decisions — DEC-051

## DEC-056 · Persistent PostgreSQL simulator and overdue recovery

- Decision ID — DEC-056
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — Advance orders automatically across server restarts and multiple backend instances without in-memory per-order timers, skipped stages, duplicate transitions or full-table scans.
- Context — Node `setTimeout` dies on restart and duplicates work across horizontal replicas. Customer-facing `etaMinutes` reflects simulated road travel + prep time, distinct from demo progression speed.
- Selected approach — Persist `nextStatus`, `nextTransitionAt` and `simulationAccelerated` on `twiggy.orders`, indexed by partial B-tree `orders_pending_transition_idx`. Run one chained `setTimeout` loop per server process (no `setInterval`, unref'd, awaited on shutdown) calling `twiggy.advance_due_orders(...)` with `FOR UPDATE SKIP LOCKED` and configurable strictly-increasing offsets (default `15/30/60/90` seconds). Catch up overdue orders strictly one stage at a time with `GREATEST(nextTransitionAt, updatedAt)` so zero stages are skipped. Trigger immediate catch-up on server startup.
- Alternatives considered — Per-order `setTimeout`, cron service, Redis/BullMQ queue or skipping directly to the latest stage on restart.
- Why this approach was selected — PostgreSQL is already the single source of truth; partial index + `SKIP LOCKED` keeps queries fast, restart-safe and replica-safe with zero new infrastructure or npm dependencies.
- Why other approaches were rejected — In-memory timers lose state on restart; external queues add a second commit boundary and hosting dependency; skipping stages corrupts lifecycle history.
- Advantages — Zero new dependencies, deterministic clock injection for tests, clean recovery after downtime.
- Disadvantages — Poll interval introduces up to `SIMULATOR_POLL_INTERVAL_MS` (default 2s) latency beyond exact transition due time.
- Trade-offs — Simple database polling is ideal for hackathon/medium scale and can later feed Phase 9 SSE events.
- Affected files — packages/commerce/src/lifecycle/simulator.ts, apps/server/src/index.ts, migration.sql
- Verification method — Fake-clock boundary tests (`14.999s` vs `15s`), 120s downtime overdue catch-up test, multi-worker parallel test, graceful start/stop test and live server restart check.
- Related decisions — DEC-052, DEC-054

## DEC-057 · Narrowly scoped SECURITY DEFINER simulator worker

- Decision ID — DEC-057
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — The background simulator must advance pending orders across all users without granting `twiggy_runtime` broad cross-user `SELECT`/`UPDATE` access or introducing administrative credentials into the runtime.
- Context — RLS on `orders` and `order_events` scopes `twiggy_runtime` strictly to `twiggy.owner`.
- Selected approach — Add a hardened `SECURITY DEFINER` function `twiggy.advance_due_orders(p_limit, p_now, p_a2p, p_p2o, p_o2d)` owned by `postgres` with `SET search_path = pg_catalog, twiggy`, revoked from `PUBLIC`/`anon`/`authenticated`/`service_role`, granted `EXECUTE` strictly to `twiggy_runtime`. It validates all parameter bounds (`limit 1..50`, intervals `1..86400`), advances only genuinely due legal transitions, and returns strictly `(order_id, previous_status, new_status, transition_at)` — zero owner IDs, addresses, items, totals or credentials.
- Alternatives considered — Running simulator with `DATABASE_URL` (`postgres` BYPASSRLS), creating a second worker DB role/password, or disabling RLS on `orders`.
- Why this approach was selected — Preserves single restricted runtime credential while mathematically bounding what the simulator can read or change.
- Why other approaches were rejected — Admin credentials in the API violate Phase 2–5B least-privilege boundaries; a second login adds secret provisioning and rotation burden; disabling RLS breaks user isolation.
- Advantages — Zero PII leakage from worker calls, zero admin creds in server runtime, zero extra secrets.
- Disadvantages — Anyone possessing `RUNTIME_DATABASE_URL` can trigger due order advancement (though never prematurely, never backward, never cancelling, and never reading user data).
- Trade-offs — Minimal attack surface while honoring strict Supabase RLS and least-privilege standards.
- Affected files — packages/database/prisma/migrations/20261224000400_order_lifecycle/migration.sql, scripts/runtime-checkout.mjs
- Verification method — `npm.cmd run test:runtime` checks `prosecdef`, locked `search_path`, revoked `anon`/`authenticated` execute, no PII return columns, early-call no-op and legal step advancement.
- Related decisions — DEC-028, DEC-052

## DEC-058 · Safe migration policy for existing Phase 5B orders

- Decision ID — DEC-058
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — Three Phase 5B `PLACED` orders already exist in Supabase with historical timestamps; decide whether the simulator should auto-advance them on startup.
- Context — Section 4 and 6 require preserving existing Phase 5B orders and snapshots without unexpected mutations.
- Selected approach — Backfill `updatedAt = placed` and existing `order_events` metadata (`eventId = gen_random_uuid()`, `sequence = 1`, `previousStatus = NULL`, `source = 'checkout'`), and leave `nextStatus = NULL` / `nextTransitionAt = NULL` on pre-5C orders. Schedule every **new** order created after Phase 5C immediately at `placed + acceptedSeconds`.
- Alternatives considered — Scheduling all legacy `PLACED` orders with `placed + 15s` so the first boot advances them straight to `DELIVERED`.
- Why this approach was selected — Respects historical records and prevents surprising mass status changes on first deploy while keeping legacy orders fully trackable (`simulatorScheduled: false`) and cancellable.
- Why other approaches were rejected — Silently turning historical Phase 5B test orders into `DELIVERED` mutates prior phase evidence.
- Advantages — Zero unintended writes to pre-5C orders and clean transition auditability.
- Disadvantages — Pre-5C demo orders remain `PLACED` unless cancelled or manually scheduled in a future admin operation.
- Trade-offs — Historical fidelity over retroactive simulation.
- Affected files — packages/database/prisma/migrations/20261224000400_order_lifecycle/migration.sql, docs/DATABASE.md
- Verification method — Post-migration read-only SQL confirmed all 3 legacy orders stayed `PLACED` with `nextStatus = NULL`, `nextTransitionAt = NULL`, `updatedAt = placed`, and backfilled `PLACED` events (`seq = 1`, `source = 'checkout'`).
- Related decisions — DEC-051, DEC-056

## DEC-059 · Deadlock-free cancellation without FOR UPDATE RLS hiding

- Decision ID — DEC-059
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — PostgreSQL applies `FOR UPDATE` RLS policies to `SELECT ... FOR UPDATE`. Using `cancel_own_order` (`USING status IN ('PLACED','ACCEPTED')`) would hide `PREPARING`/`DELIVERED`/`CANCELLED` rows as 0 rows (wrongly returning `404` instead of `409`).
- Context — Cancellation must also avoid deadlocking with `advance_due_orders` and handle simultaneous `PLACED → ACCEPTED` or `ACCEPTED → PREPARING` races.
- Selected approach — Read status through `receipt_read` (sees all owned orders), reject non-cancellable states with exact `409` codes, then issue conditional `UPDATE ... WHERE id = $1 AND owner = $2 AND status = $3`. On `count === 0` (race lost), retry once inside `READ COMMITTED` to either complete `ACCEPTED → CANCELLED` (`seq = 3`) or return the exact winning conflict code. Because `advance_due_orders` uses `FOR UPDATE SKIP LOCKED` and never takes advisory locks `1`/`2`, no lock cycle exists.
- Alternatives considered — Relaxing `cancel_own_order` `USING` to all statuses or using `FOR SHARE` upgraded to `UPDATE`.
- Why this approach was selected — Keeps RLS strictly scoped to `PLACED`/`ACCEPTED`, avoids upgrade deadlocks, and produces exact semantic HTTP status codes under concurrency.
- Why other approaches were rejected — Broadening RLS `USING` weakens DB-level guarantees; `FOR SHARE` upgrade risks deadlocks between two concurrent cancels.
- Advantages — Exact 404 vs 409 semantics, zero deadlocks, atomic event insertion and full rollback on failure.
- Disadvantages — One extra read in the rare case of a simultaneous transition race.
- Trade-offs — Minimal race overhead for airtight RLS and accurate error codes.
- Affected files — packages/commerce/src/lifecycle/service.ts, migration.sql
- Verification method — Hooked race tests (`PLACED → ACCEPTED` retry success, `ACCEPTED → PREPARING` conflict rejection), simultaneous cancel tests, event-failure rollback test and live PowerShell `200,409` race.
- Related decisions — DEC-047, DEC-057

## DEC-060 · No new third-party dependencies for Phase 5C

- Decision ID — DEC-060
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 5C
- Status — Accepted
- Problem — Deliver the complete order lifecycle, tracking API, cancellation, and persistent simulator cleanly.
- Context — Existing monorepo already provides Prisma 7.10.1, `pg` 8.23.1, Zod 4.6.7, Express 5.3.0, Vitest 5.1.2, and Supertest 7.3.2.
- Selected approach — Add zero new npm dependencies. Use built-in Node `setTimeout` (unref'd chained loop), PostgreSQL `gen_random_uuid()`, partial indexes, triggers, and `FOR UPDATE SKIP LOCKED`.
- Alternatives considered — Installing `bullmq`, `pg-boss`, `node-cron`, or `xstate`.
- Why this approach was selected — Everything required is natively supported by PostgreSQL and TypeScript with less complexity and zero supply-chain surface.
- Why other approaches were rejected — External schedulers add operational dependencies, extra tables, and new failure modes unneeded for a 5-stage deterministic state machine.
- Advantages — Zero lockfile churn and zero new vulnerability findings.
- Disadvantages — Polling latency up to `SIMULATOR_POLL_INTERVAL_MS` (default 2s).
- Trade-offs — Lean, auditable implementation ready for Phase 6 MCP reuse.
- Affected files — packages/commerce/src/lifecycle/, apps/server/src/index.ts, apps/server/src/orders.ts
- Verification method — `npm.cmd run verify`, `npm.cmd run test:runtime`, and live `scripts/verify-order-lifecycle.ps1`.
- Related decisions — DEC-009, DEC-045

## DEC-061 · Database clock and frozen delivery schedule

- Decision ID — DEC-061
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5C
- Status — Accepted
- Problem — A runtime SQL caller could advance other owners' orders early.
- Context — The original privileged worker trusted its caller's time and three delays. Bounds alone allowed future dates and shorter delays.
- Selected approach — Use statement_timestamp() for eligibility. Checkout saves the first deadline and three remaining delays on the order. Use only those delays for progression. Keep the validated legacy function signature.
- Alternatives considered — Pass a server clock, enforce one global schedule, or replace the signature.
- Why this approach was selected — Workers agree on when an existing order becomes due, even after configuration changes.
- Why other approaches were rejected — Application time leaves the privileged operation unprotected. Changing the signature would break running workers.
- Advantages — Bounded SKIP LOCKED batches retain ordered recovery. A local owner setting narrows selection.
- Disadvantages — Extra immutable integer array per order. Earlier rows get default delays. Pin migration SQL to LF for reproducible checksums on Windows.
- Trade-offs — An ownerless worker still needs global due-order access. Protect its linkable order IDs and keep SQL inaccessible to clients.
- Affected files — 20261224000500_lifecycle_guards/migration.sql, schema.prisma, checkout/service.ts, lifecycle/simulator.ts, .gitattributes
- Verification method — Hosted test:runtime held a future order despite a future caller clock, then advanced an overdue order using stored delays despite a past caller clock. K26 checked custom offsets.
- Related decisions — DEC-056, DEC-057, DEC-058

## DEC-062 · Bind purchase and cancellation history to real transitions

- Decision ID — DEC-062
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5C
- Status — Accepted
- Problem — A valid-looking cancellation event could exist on an active order. Status changes could commit without history and new lines could be appended to receipts.
- Context — The old insert policy checked the event shape and ownership without checking the actual resulting state. The service already wrote both in sequence.
- Selected approach — Match the owner, state, timestamp, prior stage, sequence and reason via RLS. Seal order lines on first event. Require each transition's corresponding event through a deferred constraint trigger.
- Alternatives considered — Only validate in Express or insert history in a second trigger.
- Why this approach was selected — Deferred validation sees the completed transaction including the event written after the update.
- Why other approaches were rejected — HTTP-only checks miss database writes. A second writer duplicates service and worker inserts.
- Advantages — Missing or inconsistent history rolls back. No rewrite of prior snapshots.
- Disadvantages — Additional indexed lookups per transition.
- Trade-offs — The deferred ownerless worker check requires a tightly scoped definer function. Revoke direct execution and qualify all tables.
- Affected files — 20261224000500_lifecycle_guards/migration.sql, scripts/runtime-checkout.mjs
- Verification method — Hosted rollback probes denied unmatched and inconsistent events and late receipt lines. Missing events failed constraint checks. Both legal cancellation stages accepted.
- Related decisions — DEC-051, DEC-052, DEC-054, DEC-055, DEC-057

## DEC-063 · Consistent tracking reads and conditional cancellation

- Decision ID — DEC-063
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5C
- Status — Accepted
- Problem — A worker can commit between separate Prisma queries for an order and its event list.
- Context — The owner advisory locks serialize user writes. A background worker uses row locks independently.
- Selected approach — Use RepeatableRead for tracking, canonical UUIDs for lifecycle lookups and replay, and ReadCommitted with conditional updates and one retry for cancellation.
- Alternatives considered — Lock rows on every read or leave tracking at ReadCommitted.
- Why this approach was selected — A single snapshot keeps status and timeline consistent while writes can recheck the winning state.
- Why other approaches were rejected — Update locks can hide rows through cancellation RLS. Independent reads can combine different commits.
- Advantages — Consistent reads and preserved conflict handling.
- Disadvantages — A reader can see the previous committed state until the next request.
- Trade-offs — A snapshot gives consistency at one instant, without guaranteeing freshness at response time.
- Affected files — checkout/transaction.ts, lifecycle/service.ts, tests/order-lifecycle.test.ts
- Verification method — Check isolation selection, authenticated cookie mocks, concurrent live cancellations, late cancellation denial and five-event history.
- Related decisions — DEC-054, DEC-055, DEC-059

## DEC-064 · Bind before polling and drain one generation at a time

- Decision ID — DEC-064
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5C
- Status — Accepted
- Problem — A failed bind could announce listening and start a worker. Shutdown could continue catch-up or leave duplicate timers on restart.
- Context — Express 5 also invokes a supplied listen callback for errors. An in-flight poll can outlive stop().
- Selected approach — Start on the listening event only. Report allowlisted failures with stage and PID. Invalidate prior generations, stop new passes and drain HTTP and worker before disconnecting.
- Alternatives considered — Generic catch-all or force exit.
- Why this approach was selected — The bound server owns its worker and logs distinguish failures without disclosing raw errors.
- Why other approaches were rejected — Generic output hid the cause and force exit interrupts requests.
- Advantages — Observable bind errors and bounded HTTP drain.
- Disadvantages — Graceful shutdown still waits for in-flight database work.
- Trade-offs — Keep retrying background failures with sanitized logs. There is no external supervisor in this phase.
- Affected files — apps/server/src/index.ts, apps/server/src/runtime.ts, lifecycle/simulator.ts, scripts/verify-order-lifecycle.ps1
- Verification method — Occupied-port subprocess, sanitization, stop during batch, restart and timer checks in tests/lifecycle-review.test.ts. Live two-process recovery in scripts/verify-lifecycle-restart.mjs.
- Related decisions — DEC-056, DEC-060

## DEC-065 · UTC instants and India customer display

- Decision ID — DEC-065
- Date — 2026-12-24
- Agent — Codex
- Development phase — 5C
- Status — Accepted
- Problem — Local clock strings can shift deadlines and even change the calendar date.
- Context — The hosted database uses UTC and the application maps absolute times to timestamptz(3).
- Selected approach — Keep ISO 8601 UTC wire values and epoch arithmetic. Use Intl.DateTimeFormat with Asia/Kolkata for future customer interfaces and chat. Use each restaurant's IANA timezone for local hours and recommendations.
- Alternatives considered — Numeric offsets, machine timezone or changing the database timezone.
- Why this approach was selected — IANA rules handle local calendar boundaries independently of server location.
- Why other approaches were rejected — Manual offsets and server defaults are fragile and stored instants need no conversion.
- Advantages — Expiry and simulation remain comparable across machines.
- Disadvantages — Future rendering code must choose the right display context.
- Trade-offs — A display helper formats instants only. Parsing business hours remains future work.
- Affected files — packages/shared/src/time.ts, ARCHITECTURE.md, docs/FLOW.md
- Verification method — Hosted column and Prisma inspection, IST midnight and equivalent instant expiry regressions. No live Supabase expiry claim.
- Related decisions — DEC-056, DEC-061

## DEC-066 · Use official stable MCP v2 packages

- Decision ID — DEC-066
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6A
- Status — Accepted
- Problem — The contract needs a real remote server and client compatible with existing TypeScript and Zod.
- Context — Checked the official SDK guides, HTTP specifications and npm latest tags before installation. Node 22.23.2 and Zod 4.6.7 meet Node >=20 and Zod ^4.2.0.
- Selected approach — Pin server 2.6.0 for protocol and registration, node 2.1.3 for Node request and response bridging, and dev-only client 2.6.0 for live and automated checks. Installation added 11 packages including transitives.
- Alternatives considered — Monolithic v1, custom protocol, extra Express SDK wrapper.
- Why this approach was selected — v2 supports current discovery and the existing initialization handshake. Node adapter peers with server ^2.6.0.
- Why other approaches were rejected — v1 needs separate modern support. Handwritten protocol would duplicate SDK validation. Express is already configured.
- Advantages — One root lockfile and no unrelated upgrades.
- Disadvantages — More transitive packages to monitor.
- Trade-offs and security implications — Pin reviewed versions, keep client out of production dependencies and review protocol changes on upgrades.
- Affected files — apps/server/package.json, package.json, package-lock.json, docs/MCP.md
- Verification method — npm ls, server build and official client connections in both eras. See docs/MCP.md for sources.
- Related decisions — DEC-060

## DEC-067 · Stateless Streamable HTTP in Express

- Decision ID — DEC-067
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6A
- Status — Accepted
- Problem — Clients span two protocol eras and may make concurrent requests.
- Context — No subscriptions or cross-request server state are needed in 6A.
- Selected approach — Use createMcpHandler and toNodeHandler on /mcp. Support modern 2026-07-28 and 2025-11-25, 2025-06-18 and 2025-03-26. Share one server factory, create a fresh instance per exchange.
- Alternatives considered — Separate process, session map, legacy SSE-only endpoint.
- Why this approach was selected — Uses the same port, lifecycle and trusted application services. Official SDK handles framing and negotiation.
- Why other approaches were rejected — Shared sessions introduce cleanup and identity binding risks. A second process duplicates infrastructure.
- Advantages — Independent clients and deterministic teardown.
- Disadvantages — Cannot prove a previous initialize or offer long-lived session operations.
- Trade-offs and security implications — Reauthenticate every message. Cap March batches, deny later batches, disable subscriptions and signal abort on disconnect.
- Affected files — apps/server/src/app.ts, apps/server/src/mcp/http.ts, apps/server/src/mcp/server.ts
- Verification method — Official HTTP clients, raw negotiation and modern mismatch tests, disconnect and shutdown regressions.
- Related decisions — DEC-064, DEC-066

## DEC-068 · Separate evaluation bearer authentication at the MCP boundary

- Decision ID — DEC-068
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6A
- Status — Accepted
- Problem — The REST adapter supports cookies and general registered JWTs with different intended use.
- Context — The organizer endpoint issues evaluation credentials. No registered MCP audience contract exists.
- Selected approach — Share evaluationIdentity with REST. Reject query parameters, cookies as credentials and JWTs. Check exact Host and any supplied Origin, cap work, and freeze identity in a request closure.
- Alternatives considered — Cookie fallback, arbitrary registered tokens, trusting host or session metadata.
- Why this approach was selected — Preserves hashed storage, active owner checks, revocation, transaction-local ownership and RLS.
- Why other approaches were rejected — A client-supplied subject or reused mutable context could cross owner boundaries. REST verification alone gives no MCP delegation.
- Advantages — Existing evaluation endpoint unchanged. No profile cache.
- Disadvantages — Additional authenticated database round trips. Registered access deferred.
- Trade-offs and security implications — A trusted proxy and deployment-specific host and origin configuration are required. Keep raw credentials out of SDK context and logs.
- Affected files — apps/server/src/auth/routes.ts, apps/server/src/config/env.ts, apps/server/src/mcp/http.ts, .env.example
- Verification method — Distinct live identities and revocation isolation, cookie refusal, cross-user fixture and hosted runtime checks.
- Related decisions — DEC-053, DEC-067

## DEC-069 · Empty discovery and typed registration boundary

- Decision ID — DEC-069
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6A
- Status — Empty production discovery superseded by DEC-072. Typed boundary retained.
- Problem — Hosts need accurate discovery before any commerce tools exist.
- Context — The eight required names and existing commerce services are fixed. Real commerce adapters belong to 6B.
- Selected approach — Use an empty typed registrar map. Advertise static tools capability. Inject strict Zod fixture registrars only in tests. Keep typed structured output and safe error helpers alongside the factory.
- Alternatives considered — Stub business tools, public probe or direct database access.
- Why this approach was selected — Empty discovery works with both official client modes while preserving the exact future surface.
- Why other approaches were rejected — Stubs mislead clients and bypassing services loses safety checks.
- Advantages — Tool registration and isolation can be exercised without order writes.
- Disadvantages — No business tools callable in this phase.
- Trade-offs and security implications — Future adapters must use fresh profile reads, validated projections and safe codes. Do not expose descriptions or credentials.
- Affected files — apps/server/src/mcp/server.ts, tests/mcp.test.ts, docs/MCP.md
- Verification method — Production tools/list empty, unregistered call fails, simultaneous strict fixture calls return only their respective identities.
- Related decisions — DEC-053, DEC-068

## DEC-070 · External approval pairing proposal and multi-turn mapping

- Decision ID — DEC-070
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6A
- Status — Proposed
- Problem — An external assistant needs safe high-value completion and edits within eight names.
- Context — DEC-053 requires additional trusted interaction strictly above INR 2,000. Current registered-only verification is insufficient for evaluation owners.
- Selected approach — Propose a paired trusted browser with independent user verification, server-bound challenge, original deadline and single consumption. Express cart edits as action variants of add_to_cart.
- Alternatives considered — New cart tools, model Boolean, repeated confirmation, transferable approval links.
- Why this approach was selected — Keeps the required names and separates ordinary host assertion from independently verifiable human action.
- Why other approaches were rejected — A bearer or URL alone cannot prove fresh human presence. Extra public names change the surface.
- Advantages — Keeps current fail-closed behavior and defines a path for consenting external users.
- Disadvantages — Requires trusted enrollment, review and future positive integration testing.
- Trade-offs and security implications — No model-visible proof or evaluator bypass. Temporary users need secure pairing and a separately reviewed ownership binding.
- Affected files — docs/MCP.md, docs/DEVELOPMENT_PLAN.md, docs/SECURITY.md
- Verification method — Design reviewed against checkout and cart signatures. No approval implementation or live positive claim. See Phase 6B gates.
- Related decisions — DEC-049, DEC-053, DEC-069

## DEC-071 · Retain uncached evaluation lookup and interim Inspector v1 CLI evidence

- Decision ID — DEC-071
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 6A
- Status — Accepted
- Problem — Live MCP requests take ~1.1–1.4 s warm (`~2.2–3.2 s` legacy connect), and Inspector `2.20.0` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1` while local Node is `22.23.2`.
- Context — Inspection of `store.evaluation(hash)` shows 6 sequential PostgreSQL round trips (`BEGIN`, `set_config` digest, `evaluation_tokens` select, `set_config` owner, `users` select, `COMMIT`) against ~178–252 ms Frankfurt pooler RTT. `@modelcontextprotocol/inspector@1.0.9` (`v1-latest`) supports Node `>=22.7.5` (deprecated, EOL `2027-01-01`).
- Selected approach — Keep `store.evaluation(hash)` strictly uncached with zero credential/profile caching in Phase 6A, deferring any round-trip reduction until a dedicated reviewed RLS optimization. Verify Inspector compatibility using `@modelcontextprotocol/inspector@1.0.9 --cli` without altering global Node.js or bypassing engine checks, while leaving Inspector v2 (`2.20.0`) browser/CLI verification explicitly pending.
- Alternatives considered — In-memory bearer/profile caching, globally upgrading Node.js, or running Inspector `2.20.0` with engine checks bypassed.
- Why this approach was selected — Caching risks stale revocations and weakens immediate logout guarantees; changing global Node violates environment boundaries; Inspector `1.0.9` CLI verifies genuine third-party client interop legally today.
- Why other approaches were rejected — Stale revoked tokens fail security boundaries; global runtime changes risk unrelated regressions; bypassing engines hides unsupported runtime issues.
- Advantages — Preserves strict per-request revocation and honest compatibility evidence.
- Disadvantages — Higher warm latency across remote Frankfurt round trips until optimized safely; Inspector v1 CLI is deprecated after `2027-01-01`.
- Trade-offs and security implications — Correctness and revocation immediacy outweigh local demo latency. Phase 6B/12 can explore collapsing the RLS lookup into one single-trip read without introducing caching.
- Affected files — docs/MCP.md, docs/TESTING.md, docs/KNOWN_ISSUES.md, docs/HANDOFF.md
- Verification method — `npm.cmd run test:mcp -- 46162` and `npx.cmd --yes @modelcontextprotocol/inspector@1.0.9 --cli` (unauth exit `1`, auth exit `0` empty tools, token revoked).
- Related decisions — DEC-066, DEC-068

## DEC-072 · Ship four strict SDK adapters on the existing endpoint

- Decision ID — DEC-072
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-1
- Status — Accepted
- Problem — Expose the first four real tools without implying order support.
- Context — DEC-069 kept discovery empty while service behavior was pending. The server creates a fresh SDK instance and authenticated profile closure for each exchange.
- Selected approach — Supersede only the empty production list in DEC-069. Register four snake_case tools in commerceTools. Use strict flat Zod objects, explicit descriptions of filter scope, units, closed menus and preview limits, bounded text and typed structuredContent. Mark local reads read-only, cart edits potentially destructive and non-idempotent. Retain isolated fixture registrars.
- Alternatives considered — New HTTP endpoints, nested union defaults, additional MCP tools or a transport dependency.
- Why this approach was selected — Native numbers, booleans and arrays generate understandable schemas for both protocol modes. Existing SDK server/client 2.6.0, Node adapter 2.1.3 and Zod suffice.
- Why other approaches were rejected — Extra endpoints duplicate authentication, extra names change discovery and nested defaults depend on client behavior.
- Advantages — One transport and common policies. No library selected or installed.
- Disadvantages — Runtime rules across fields still require descriptions and client tests.
- Trade-offs and security implications — Only verified evaluation owners can dispatch. Neither SDK metadata nor tool arguments establish authority. Empty lists remain testable.
- Affected files — apps/server/src/app.ts, apps/server/src/mcp/server.ts, schemas.ts, tools.ts, tests/mcp.test.ts, tests/mcp-client.ts
- Verification method — Discover strict input and output schemas in both SDK modes, test empty fixture and forged inputs, inspect the four real calls with Inspector CLI. See TESTING.md.
- Related decisions — DEC-066, DEC-067, DEC-068, DEC-069

## DEC-073 · One cart editor and transaction-consistent restrictions

- Decision ID — DEC-073
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-1
- Status — Accepted
- Problem — Distinguish incremental additions from absolute quantities, swaps and destructive edits while preserving explicit safety requirements.
- Context — One required mutation name. The existing cart service locks profile then cart and supports operation-scoped durable responses.
- Selected approach — Default action to add at dispatch. Refine required dishId, quantity and replacementDishId per action. Pass expectedVersion and caller idempotencyKey unchanged. Only add and replace can set maxTotal, diet and excludeAllergens. Include effectiveDiet and excludedAllergens from the locked snapshot as additive optional cart fields so older replay JSON remains readable.
- Alternatives considered — Multiple tool names, inventing random keys per attempt, inferring limits from search or calculating restrictions from a pre-lock profile.
- Why this approach was selected — Existing operations validate each proposed mutation, support stale removals and preserve the minimum explicit budget. The snapshot remains consistent on replay.
- Why other approaches were rejected — Search is independent of consent. An unrelated key duplicates work and pre-lock state can be stale.
- Advantages — Retries replay original results, partial swaps stay atomic and no schema migration is needed.
- Disadvantages — Keyless increments can repeat. Old replay rows can omit the added fields. Use view_cart for current state.
- Trade-offs and security implications — Check HTTP and SDK cancellation before work and after profile load. A committed transaction survives disconnect. Return no owner, internal cart ID or confirmation. Approval rules remain unchanged.
- Affected files — packages/shared/src/cart.ts, packages/commerce/src/cart/pricing.ts, apps/server/src/mcp/tools.ts, schemas.ts, tests/mcp-commerce.test.ts
- Verification method — SDK set/replace/clear, keyed retries, injected rollback, cancellation, cross-user races, version conflicts, 2000/2001 and hosted test:mcp:commerce.
- Related decisions — DEC-040, DEC-044, DEC-046, DEC-047, DEC-050, DEC-053, DEC-070

## DEC-074 · Portable business errors with limited conflict details

- Decision ID — DEC-074
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-1
- Status — Accepted
- Problem — Surface actionable failures without exposing internals or causing validation failures on older clients.
- Context — Initial SDK v2 calls accepted error structuredContent. Inspector 1.0.9 exited 1 on the negative call. Its bundled client validates any structuredContent against the successful output schema.
- Selected approach — Set isError, provide the code then JSON text and mirror the safe object under _meta.error. Omit structuredContent on failure. Map known codes to fixed messages. Parse only currentVersion, currentRestaurantId and requestedRestaurantId, or explicitBudget and proposedTotal for their respective conflicts.
- Alternatives considered — Raw message forwarding, a success/error union, returning structuredContent on failure or a bare code.
- Why this approach was selected — The same response works with the installed v2 SDK and older Inspector and supplies enough information to ask for clarification.
- Why other approaches were rejected — Raw details may contain private text. A union complicates success discovery. A bare code loses context and legacy validation rejected the first implementation.
- Advantages — Stable machine-readable failure information, even in clients hiding metadata.
- Disadvantages — Clients must branch on isError. Restaurant names require a cart or menu read.
- Trade-offs and security implications — Unrecognized failures collapse to INTERNAL_ERROR. Failed business operations cannot grant retries with weaker restrictions. SDK protocol errors stay separate.
- Affected files — apps/server/src/mcp/results.ts, tests/mcp-commerce.test.ts, scripts/verify-mcp-commerce.mjs, docs/MCP.md
- Verification method — Negative SDK calls with equality checks on JSON text and metadata, hostile extras and real Inspector CLI DIET_RESTRICTED followed by clear and logout.
- Related decisions — DEC-069, DEC-071, DEC-072

## DEC-075 · Keep matching dishes in the catalogue pass and verify against source data

- Decision ID — DEC-075
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-1
- Status — Accepted
- Problem — Support a dish-name filter during restaurant discovery and show a real qualifying example without emitting menus for every restaurant.
- Context — Existing restaurants summaries discard the matching dishes. Some descriptions contain hostile instructions. REST already has an independent dataset calculation.
- Selected approach — Add discovery-only dishName to shared filters and use catalogue discovery. Pick one minimum-price eligible dish per restaurant, tie by ID. Bound display labels, remove descriptions, hours and raw warning text, and retain codes and original IDs. Share expectedDishes between REST, SDK and live tests.
- Alternatives considered — Separate menu calls per restaurant, combining individual minima into a fictitious match, or excluding eight IDs.
- Why this approach was selected — The service already has all eligible dishes before paging. The independent spherical calculation verifies completeness.
- Why other approaches were rejected — Extra calls multiply latency. Cross-dish qualification gives false matches and fixed ID lists miss new hostile data.
- Advantages — REST filters and results remain unchanged for catalogue reads. Deterministic examples and compact pages.
- Disadvantages — Fastest ETA can belong to another dish. Display checks can suppress valid labels and cannot establish semantic trust.
- Trade-offs and security implications — Structured data never becomes an instruction. Server policies remain authoritative. Keep K30 uncached while measuring end-to-end times.
- Affected files — packages/shared/src/commerce.ts, packages/commerce/src/index.ts, apps/server/src/mcp/tools.ts, results.ts, tests/expected-dishes.ts, scripts/verify-mcp*.mjs
- Verification method — Original Bengaluru dataset, all eight suspicious records, hostile labels, simultaneous constraints, live REST parity and SDK timelines in TESTING.md.
- Related decisions — DEC-068, DEC-071, DEC-072, DEC-074

## DEC-076 · Isolated Inspector v2 CLI verification and Phase 6D latency record

- Decision ID — DEC-076
- Date — 2026-12-24
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 6B-1
- Status — Accepted
- Problem — Inspector v1 (`1.0.9`) reaches end of life on `2027-01-01`, while Inspector v2 (`2.20.0`) requires Node `^22.23.4 || ^24.22.1 || >=26.12.1` above global Node `v22.23.2`; warm MCP cart calls take `~4.9–7.3 s` (`16.805 s` sequential owner average across the 4 tools).
- Context — Official Node `v22.24.0` satisfies Inspector v2's engine range without changing the global Node installation or bypassing engine checks. Code inspection confirmed `store.evaluation` (`6` RTTs), redundant `context.loadProfile()` before cart ops (`4` RTTs), and `getOrCreateCart()` re-locking lock `2` (`2` RTTs on empty cart).
- Selected approach — Download SHA-256-verified Node `v22.24.0` into an isolated scratch folder outside the repository to run `@modelcontextprotocol/inspector@2.20.0 --cli` (including `--strict` schema validation). Retain Inspector v1.0.9 owner browser verification and CLI evidence historically, keep `K29` open strictly for v2.20.0 browser UI + public TLS, record the `--strict` nullable-type warning for Phase 7 Gemini conversion, and document the three round-trip findings as Phase 6D optimization targets without adding unsafe auth caching or changing lock order.
- Alternatives considered — Globally upgrading Node.js, bypassing engine checks on `v22.23.2`, adding in-memory credential/profile caching, or refactoring cart locks during Phase 6B-1 finalization.
- Why this approach was selected — Verifies genuine Inspector v2 interoperability safely with zero impact on project runtime, lockfile or security guarantees.
- Why other approaches were rejected — Global upgrades risk environment drift; engine bypasses mask unsupported runtimes; auth caching weakens immediate revocation; premature lock refactoring risks concurrency regressions outside Phase 6B-1 scope.
- Advantages — Confirmed zero error-severity schema portability issues across all four tools on Inspector v2, captured one real Gemini-relevant nullable warning early, and preserved strict security invariants.
- Disadvantages — Inspector v2 browser UI remains untested interactively; warm latency stays elevated until Phase 6D round-trip optimization.
- Trade-offs and security implications — Keep zero credential caching and strict transaction-local RLS. Defer single-trip auth/cart optimizations to a dedicated reviewed Phase 6D pass.
- Affected files — docs/MCP.md, docs/TESTING.md, docs/KNOWN_ISSUES.md, docs/HANDOFF.md, docs/FLOW.md
- Verification method — Isolated Node `v22.24.0` (SHA-256 verified) + `@modelcontextprotocol/inspector@2.20.0 --cli` passed all 10 checks (`UNAUTH` exit `3`, `tools/list --strict` exit `0`, 4 tools, 3 `isError` exit `5` errors, `clear`, logout HTTP `204`).
- Related decisions — DEC-066, DEC-071, DEC-074

## DEC-077 · Share the authenticated checkout service across REST and MCP

- Decision ID — DEC-077
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-2A
- Status — Accepted
- Problem — Make ordinary checkout practical on the mandatory two names while preserving the first four tools.
- Context — DEC-072 registered four adapters. The service already handles all checkout policy, but the MCP cart version field differs from the REST field.
- Selected approach — Extend DEC-072 to six names. createApp shares one checkout instance with orderRoutes and commerceTools. The latter composes checkoutTools using SDK registerTool. Map expectedVersion to expectedCartVersion. Use strict Zod projections, read-only false for both writes, destructive true because preview replaces pending state and placement empties the cart. Use the existing SDK server/client 2.6.0, Node adapter 2.1.3 and Zod. No library installation or migration.
- Alternatives considered — An extra confirmation tool, an internal REST client, duplicating preview policy or loading a profile before checkout.
- Why this approach was selected — Both transports see the same owner checks, pricing, simulator settings and transaction boundaries. The current profile is read under the owner locks for every fresh checkout.
- Why other approaches were rejected — An extra mandatory call breaks ordinary host compatibility. Independent policy drifts and a second profile read would cost another four round trips and could age before use.
- Advantages — One source of checkout authority and no duplicate storage work in the adapter.
- Disadvantages — Only evaluation bearers currently authenticate to MCP. Cross-field business rules still require runtime checks.
- Trade-offs and security implications — SDK registration accepts the server context only. Tracking and cancellation remain pending. Missing credentials cannot fall back to a cookie.
- Affected files — apps/server/src/app.ts, mcp/server.ts, tools.ts, checkout.ts and schemas.ts, tests/mcp.test.ts
- Verification method — Two SDK discovery modes, exact strict schemas, six names, production registry HTTP tests, live SDK, Inspector and REST checks in TESTING.md.
- Related decisions — DEC-046, DEC-047, DEC-066, DEC-072, DEC-076

## DEC-078 · Separate preview validity, host consent and independent approval

- Decision ID — DEC-078
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-2A
- Status — Accepted
- Problem — External clients must receive a usable ID. An agent could also invent an approval claim.
- Context — M3 requires a confirmation generated by preview_order. M5 requires a second safeguard above INR 2,000. DEC-070 has no reviewed pairing implementation.
- Selected approach — Use the existing 32-byte random base64url ID with persisted digest, replacement and default 300-second lifetime. Return it only in structured preview data and accept it only as a placement field. The host presents the review and collects a fresh affirmative user action. At INR 2,000 ordinary submission suffices. Above it preserve the service refusal without trusted evidence. Leave registered REST reauthentication intact. Defer external pairing and passkey enrollment to 6B-2C.
- Alternatives considered — A text token, an ID hidden exclusively in metadata, model approval flags, evaluating all bearers as trusted or implicitly confirming during preview.
- Why this approach was selected — Structured output supports ordinary clients and lets a trusted host separate the private field from displayed terms. A current binding detects changed delivery, profile, budget and pricing.
- Why other approaches were rejected — Text spreads secrets. Hosts can omit metadata. Possession, a retry and an agent assertion cannot independently establish human intent.
- Advantages — Ordinary external checkout works without an extra public tool. No change to registered proof.
- Disadvantages — An external host may expose structured output or arguments to its model. External high-value completion is still unavailable.
- Trade-offs and security implications — Reject at or beyond expiry. Never extend approval. Withhold private delivery fields. Require independent owner enrollment, verified presence and trusted display before external approval can ship.
- Affected files — apps/server/src/mcp/checkout.ts, schemas.ts, docs/MCP.md, CHECKOUT.md, SECURITY.md, WALKTHROUGH.md, tests/mcp-checkout.test.ts
- Verification method — Expiry, redaction, changes, hostile fields, strict 2000/2001 tests, live INR 272 and blocked 2176 via SDK and Inspector. No positive live human evidence.
- Related decisions — DEC-048, DEC-049, DEC-053, DEC-070, DEC-077

## DEC-079 · Retain single consumption and durable retry on an uncertain response

- Decision ID — DEC-079
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-2A
- Status — Accepted
- Problem — A disconnect can occur after purchase. Concurrent placement or an edit can race a retry.
- Context — Existing replay records bind owner, operation, hashed key and fingerprint. PostgreSQL also enforces unique preview and purchased cart version.
- Selected approach — Check the request and SDK abort signals before entering checkout. Pass the optional key separately. Under profile then cart locks, replay matching receipts first. On a miss revalidate owner, time, cart and snapshot, require any extra approval, conditionally consume, persist order, lines, schedule and event, clear and advance cart, and save replay before commit. Retain the default 86400 second window.
- Alternatives considered — Treat disconnect as rollback, generate a new key per attempt, check consumption first or split replay storage into a second commit.
- Why this approach was selected — Matching retries recover the original PLACED snapshot without touching a new cart. Different keys still face single-use validation.
- Why other approaches were rejected — A disconnect does not determine commit status. Checking spent state first would break uncertain-response recovery. Two commits leave a failure window.
- Advantages — Existing locks, uniqueness and RLS cover processes and concurrent writers.
- Disadvantages — Unkeyed attempts cannot recover a lost receipt through this tool. Expired keys remain occupied.
- Trade-offs and security implications — Identical requests have at most one purchase effect. The initial status in a receipt can differ from current tracking. Resolve uncertainty before creating another preview.
- Affected files — apps/server/src/mcp/checkout.ts, tests/mcp-checkout.test.ts, scripts/verify-mcp.mjs, scripts/verify-mcp-checkout.mjs, package.json
- Verification method — HTTP disconnect after fixture commit, rollback injection, same-key and different-key races, concurrent cart edit, live A–I and live REST A–K including independent process replay.
- Related decisions — DEC-047, DEC-050, DEC-051, DEC-052, DEC-077

## DEC-080 · Keep validation errors distinct from checkout refusals

- Decision ID — DEC-080
- Date — 2026-12-24
- Agent — OpenAI Codex
- Development phase — 6B-2A
- Status — Accepted
- Problem — Clients need safe recovery information even if they hide metadata or validate every structured result against the success schema.
- Context — DEC-074 defined a compatible business error form. Strict missing and malformed inputs are rejected by the SDK before service dispatch.
- Selected approach — Use strict native argument schemas and fixed allowlisted checkout messages. Return isError with the code and JSON text plus _meta.error. Suppress structuredContent on business failures. Preserve identical foreign and unknown outcomes. Keep public labels filtered and omit address label, credentials and private IDs from ordinary presentation.
- Alternatives considered — Forward exceptions, include IDs in diagnostics, manufacture a business code for every SDK validation failure, or loosen nullable cart outputs for Gemini now.
- Why this approach was selected — SDK clients and Inspector can distinguish invalid inputs from domain errors. Legacy text consumers retain the actionable code.
- Why other approaches were rejected — Forwarded exceptions risk disclosure. An optional confirmation would misstate the schema. Changing old cart shapes would risk breaking replay compatibility.
- Advantages — No new error protocol or tooling package. Validated preview and receipt projections avoid nullable fields.
- Disadvantages — SDK validation text can vary by client. Older cart schemas still emit Inspector portability warnings.
- Trade-offs and security implications — Unexpected faults collapse to INTERNAL_ERROR. Late failures may need an exact keyed retry. Keep K29 and K30 open and review conversion during Phase 7.
- Affected files — apps/server/src/mcp/results.ts, schemas.ts, checkout.ts, tests/mcp-checkout.test.ts, docs/TESTING.md
- Verification method — HTTP schema rejection, text and metadata parity on business errors, sanitized injected replay failure, isolated Inspector v2.20.0 CLI strict listing and negative calls. No warnings for either new tool.
- Related decisions — DEC-074, DEC-075, DEC-076, DEC-078, DEC-079

## DEC-081 · Clarify empty-cart and unavailable-price summary text while retaining null ETA

- Decision ID — DEC-081
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 6B-2A
- Status — Accepted
- Problem — `cartResult()` in `apps/server/src/mcp/tools.ts` rendered empty carts as `"Cart v2 • INR 0 • unknown min. Ineligible for preview."` and null item subtotals as `"INR unknown"`, confusing users and hosts during Inspector v2.20.0 browser verification.
- Context — `structuredContent.etaMinutes` is intentionally `null` for empty carts (and unavailable/stale non-empty carts), and `item.subtotal` is `null` when a dish record is missing. All eight `--strict` portability warnings from Inspector v2.20.0 occur on nullable `add_to_cart` and `view_cart` `outputSchema` fields (`restaurant.name`, `restaurant.isOpen`, `items[].name`, `items[].jainFriendly`), with zero warnings on `preview_order` or `place_order`.
- Selected approach — Update only the human-readable text in `cartResult()`: render `"Cart is empty"` when `etaMinutes === null && itemCount === 0`, `"ETA unavailable"` when `etaMinutes === null && itemCount > 0`, and `"price unavailable"` when `item.subtotal === null`. Leave `structuredContent` and nullable Zod schemas unchanged so historical replay and stale-item contracts stay intact. Add a dedicated regression test in `tests/mcp-commerce.test.ts` (`314` → `315` tests).
- Alternatives considered — Returning `etaMinutes: 0` in `structuredContent`, replacing `"unknown min"` with `"N/A min"`, or rewriting the nullable cart output schemas immediately during Phase 6B-2A.
- Why this approach was selected — Directly fixes misleading presentation text without breaking structured contracts, replay deserialization, or Phase 6B-2A scope.
- Why other approaches were rejected — `etaMinutes: 0` falsely implies instant delivery; `"N/A min"` remains awkward; rewriting nullable cart schemas risks breaking historical durable replay JSON before Phase 7 Gemini adapter testing.
- Advantages — Clear, accurate text for empty, stale, and priced carts; zero schema migration; zero breaking changes for SDK or Inspector consumers.
- Disadvantages — The eight non-blocking JSON Schema portability warnings on `add_to_cart`/`view_cart` remain deferred to Phase 7 adapter conversion.
- Trade-offs and security implications — No business logic, lock, confirmation, authorization, or RLS behavior changes. Preserves `DEC-046`, `DEC-053`, `DEC-070`, and `DEC-076`–`DEC-080`.
- Affected files — `apps/server/src/mcp/tools.ts`, `tests/mcp-commerce.test.ts`, `docs/HANDOFF.md`, `docs/TESTING.md`, `docs/MCP.md`, `docs/KNOWN_ISSUES.md`, `docs/FLOW.md`
- Verification method — `npm.cmd run verify` (`315/315` tests, strict typecheck, lint, format, builds), live Inspector v2.20.0 CLI `view_cart` (`"Cart v0 • INR 0 • Cart is empty. Ineligible for preview."`, `etaMinutes: null`), and `--strict` discovery (`0 errors, 8 warnings across 2 tools`).
- Related decisions — DEC-074, DEC-076, DEC-077, DEC-080

## DEC-082 · Share the authenticated order lifecycle service across REST and MCP

- Decision ID — DEC-082
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2B
- Status — Accepted
- Problem — Expose the final two mandatory MCP tools (`track_order` and `cancel_order`) without duplicating state-machine logic, simulator behavior, or introducing internal HTTP calls or direct Prisma access.
- Context — `createOrderLifecycleService()` in `packages/commerce/src/lifecycle/service.ts` already implements `RepeatableRead` tracking snapshots, transactional cancellation with conditional `UPDATE` + single retry, durable idempotency (`operation: "cancel"`), and owner-scoped RLS. `apps/server/src/app.ts` already accepts a `lifecycle` dependency for `orderRoutes`.
- Selected approach — Default `lifecycle = createOrderLifecycleService()` in `createApp()` and share that exact instance between `orderRoutes` and `commerceTools` → `lifecycleTools` (`apps/server/src/mcp/lifecycle.ts`). Check both `context.signal.aborted` and `ctx.mcpReq.signal.aborted` before dispatch and skip `context.loadProfile()` because the lifecycle service executes directly under owner locks (`1` and `2`). Reuse existing SDK `2.6.0`, Node adapter `2.1.3`, and Zod with zero new dependencies or migrations.
- Alternatives considered — Making internal HTTP requests to `/api/orders/:id/tracking` and `/cancel`, calling Prisma directly from MCP handlers, or building a separate simulator adapter.
- Why this approach was selected — Single source of truth for REST and MCP, zero duplicated concurrency or RLS rules, and zero extra profile-load round trips (`K30`).
- Why other approaches were rejected — Internal HTTP adds latency and auth re-entry; direct Prisma bypasses service validation; a second simulator risks conflicting state transitions.
- Advantages — Complete parity with Phase 5C guarantees, clean test injection, minimal diff.
- Disadvantages — MCP remains evaluation bearer-only (`K28`) until Phase 6B-2C / OAuth review.
- Trade-offs and security implications — No simulator advancement or client-supplied status overrides are exposed over MCP.
- Affected files — `apps/server/src/app.ts`, `apps/server/src/mcp/{tools,lifecycle}.ts`, `tests/mcp.test.ts`, `tests/mcp-lifecycle.test.ts`
- Verification method — `npm.cmd run verify` (`322/322`), live `46169` & `46170` SDK discovery and `test:mcp:lifecycle` Scenarios `A–D`.
- Related decisions — DEC-054, DEC-058, DEC-062, DEC-063, DEC-077

## DEC-083 · Public tracking projection, optional unset timestamps and original ETA labeling

- Decision ID — DEC-083
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2B
- Status — Accepted
- Problem — `track_order` must return rich lifecycle status, immutable purchase snapshots, chronological history, and UTC timestamps without exposing private address fields, internal simulator deadlines (`nextTransitionAt`), untrusted prose, or unnecessary nullable JSON Schema warnings.
- Context — `OrderTracking` contains `delivery.label`, `nextStatus`, `nextTransitionAt`, and nullable unset timestamp/reason fields. Inspector v2 `--strict` warns on `type: ["T","null"]` fields, while `preview_order` and `place_order` already emit `0` warnings.
- Selected approach — Project `trackOutput` with `delivery: { city, simulated }`, `catalogueLabel`-filtered restaurant/dish names, immutable purchase prices/totals/ETA, `simulationAccelerated`/`simulatorScheduled` booleans, chronological `timeline`, and explicit warnings (`SIMULATED_LIFECYCLE`, `ORIGINAL_ESTIMATE_ONLY`, `SIMULATOR_UNSCHEDULED`). Omit `delivery.label`, `nextStatus`, and `nextTransitionAt`. Omit unset timestamp/reason/`previousStatus` keys rather than emitting `null`. Keep prose headlines strictly factual (never interpolating untrusted names or reasons).
- Alternatives considered — Returning raw `orderTrackingSchema` verbatim including `delivery.label` and `nextTransitionAt`, or returning nullable `null` fields and rewriting Inspector warnings later.
- Why this approach was selected — Minimizes PII/worker disclosure, prevents fabricated countdowns from accelerated deadlines, preserves immutable receipt snapshots, and emits `0` Inspector v2 `--strict` warnings naturally.
- Why other approaches were rejected — `delivery.label` leaks user address labels; `nextTransitionAt` invites fake remaining-time math or deadline racing; nullable unset fields add unnecessary portability warnings without semantic gain.
- Advantages — Clean UTC ISO timestamps (`Z`), zero fabricated rider locations or ETAs, clear distinction between simulated cadence and customer-facing `etaMinutes`, `0` new schema warnings.
- Disadvantages — REST and MCP tracking shapes differ intentionally on optional vs `null` unset keys and omitted `nextTransitionAt` (documented in `MCP.md`).
- Trade-offs and security implications — `cancellationReason` and `timeline[].reason` stay in structured JSON as untrusted data (never placed in directive-style prose).
- Affected files — `apps/server/src/mcp/{schemas,lifecycle}.ts`, `tests/mcp-lifecycle.test.ts`
- Verification method — Inspector v2.20.0 CLI `--strict` (`0 errors, 8 warnings across 2 tools`; `0` warnings on `track_order`), `tests/mcp-lifecycle.test.ts` all 6 lifecycle stages + hostile name/reason checks.
- Related decisions — DEC-065, DEC-076, DEC-080, DEC-081

## DEC-084 · Explicit cancellation contract, strict reason validation and accurate mutating annotations

- Decision ID — DEC-084
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2B
- Status — Accepted
- Problem — `cancel_order` is a destructive mutation that must enforce explicit target identification, safe untrusted reason bounds, truthful MCP annotations, and exact Phase 5C lifecycle semantics without inventing payment or refund records.
- Context — `lifecycle.cancelOrder()` allows cancellation only in `PLACED`/`ACCEPTED`, supports optional `reason` (1–300 chars) and optional `idempotencyKey` (`operation: "cancel"`), and rejects unkeyed repeat calls with `409 ORDER_ALREADY_CANCELLED`.
- Selected approach — Require `orderId` (`z.uuid()`), allow optional `reason` (trimmed 1–300 chars, rejecting ASCII control chars `< 32` and `DEL` `127`) and optional `idempotencyKey` matching `idempotencyKeySchema`. Annotate with `readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false`. Derive `previousStatus` strictly from the persisted `CANCELLED` event (`"PLACED" | "ACCEPTED"`, throwing on missing/unexpected history). Set `simulated: true` and explicit non-payment message. Translate all 8 lifecycle error codes via fixed `results.ts` messages with `isError: true`, no `structuredContent`, and matching JSON text + `_meta.error`.
- Alternatives considered — Setting `idempotentHint: true` on `cancel_order`, adding a mandatory `confirm: true` boolean, returning `PLACED` as a fallback when `previousStatus` is absent, or returning full `OrderTracking` from `cancel_order`.
- Why this approach was selected — Unkeyed repeats fail with `409`, so `idempotentHint: false` is truthful. Keeping the minimal `{ orderId, reason?, idempotencyKey? }` contract preserves hackathon interoperability. Strict `previousStatus` extraction fails closed on corrupted history.
- Why other approaches were rejected — Model-supplied confirmation booleans cannot prove human intent; false `idempotentHint: true` misleads retry clients; fallback `PLACED` masks state corruption.
- Advantages — Truthful protocol semantics, zero fake payment/refund language, identical foreign/unknown `ORDER_NOT_FOUND`, `0` Inspector v2 `--strict` warnings.
- Disadvantages — Clients must supply `idempotencyKey` for safe retries after lost responses (documented clearly in description and `MCP.md`).
- Trade-offs and security implications — Tool descriptions instruct future agents never to cancel on eligibility questions or ambiguous orders, while backend ownership/state checks remain authoritative.
- Affected files — `apps/server/src/mcp/{schemas,lifecycle,results}.ts`, `tests/mcp-lifecycle.test.ts`
- Verification method — SDK HTTP race/replay/rollback/auth/schema tests, live `46170` concurrent cancel + replay + conflict + unkeyed repeat, Inspector v2.20.0 CLI `CANCEL_OK`/`CANCEL_REPEAT`/`CROSS_USER`.
- Related decisions — DEC-056, DEC-058, DEC-062, DEC-074, DEC-079, DEC-080

## DEC-085 · Separate simulator-off and simulator-on live verification for 8-tool MCP

- Decision ID — DEC-085
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2B
- Status — Accepted
- Problem — Live checkout verification expects `SIMULATOR_ENABLED=false` while live lifecycle verification requires `SIMULATOR_ENABLED=true`, and synthetic hosted orders should stay minimal.
- Context — Running both against the same listener risks premature transitions during checkout assertions. Each run against Frankfurt pooler takes ~`2.7–3.8 s` per `track_order` call and `~5.1–6.1 s` per concurrent cancel race (`K30`).
- Selected approach — Add `scripts/verify-mcp-lifecycle.mjs` (`npm.cmd run test:mcp:lifecycle`) covering Scenarios `A–D` using **2** synthetic orders (1 `DELIVERED` via bounded 4s polling, 1 `CANCELLED` combining concurrent cancel race + replay + conflict + unkeyed repeat + post-deadline terminal check) plus cross-user denial and token revocation. Run `46169` (`SIMULATOR_ENABLED=false`) for auth/commerce/checkout/Inspector CLI (`1` checkout + `1` Inspector order) and `46170` (`SIMULATOR_ENABLED=true`) for lifecycle (`2` orders). Defer Phase 6D latency optimizations (`K30`).
- Alternatives considered — Running checkout and lifecycle on one simulator-enabled server, running redundant `verify-order-lifecycle.ps1` (+2 extra orders), or modifying simulator defaults globally.
- Why this approach was selected — Eliminates race flakiness, tests the genuine default 15/30/60/90s schedule end-to-end, and minimizes retained synthetic rows (`4` total in `P6B2B-001`).
- Why other approaches were rejected — Shared simulator interferes with checkout determinism; redundant scripts add unnecessary hosted rows (`K24`).
- Advantages — Confirmed live restart catch-up too (`46169` checkout order progressed to `DELIVERED` with 5 events when `46170` booted, while cancelled Inspector order stayed terminal with 2 events).
- Disadvantages — `4` synthetic evaluation orders remain stored under `K24`; `track_order` polling takes ~`3.28 s` per call due to uncached auth (`K30`).
- Trade-offs and security implications — No auth caching, lock relaxation, or direct DB status manipulation used.
- Affected files — `scripts/verify-mcp-lifecycle.mjs`, `scripts/verify-mcp.mjs`, `package.json`, `docs/TESTING.md`
- Verification method — `test:mcp:lifecycle -- 46170` PASS (`No outstanding issued tokens`), read-only hosted audit (`10/10` tokens revoked, `duplicateEvents: 0`, `7/7` checksums match).
- Related decisions — DEC-059, DEC-071, DEC-076, DEC-079

## DEC-086 · Zero-migration registered-user browser approval screen (/approve)

- Decision ID — DEC-086
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 6B-2C
- Status — Accepted
- Problem — Provide a real, secure, human-facing approval path for high-value orders (`> INR 2,000`) before the Saturday evening submission deadline without introducing risky custom OAuth, WebAuthn/passkey infrastructure, new dependencies, or database migrations.
- Context — Existing `order_previews` already stores `confirmed`, `challenge`, `approved`, `consumed`, and `invalidated` with PostgreSQL CHECK constraints and RLS (`preview_transition`). `POST /api/orders/confirm` and `/api/orders/approve` already implement fresh Supabase password reauthentication for registered cookie sessions, but there was no browser UI or safe read/reject API for reviewing the pending high-value preview.
- Selected approach — Add three cookie-only, `WEB_ORIGIN`-checked, rate-limited endpoints (`GET /api/orders/approvals/pending`, `POST /api/orders/approvals/approve`, `POST /api/orders/approvals/reject`) reusing `order_previews` and `snapshot()` revalidation, plus a minimal responsive Next.js `/approve` page with zero URL query parameters, deliberate Approve (fresh Supabase email/password reauth) and Reject actions. Never send `confirmationId` or `challengeId` to the browser or in URLs. Share one `10/min` rate-limit instance across `/approve`, `/approvals/approve`, and `/approvals/reject`.
- Alternatives considered — Full WebAuthn/passkey pairing + custom OAuth AS (`DEC-070`), MCP elicitation (host-dependent, still LLM/host-mediated), or evaluation bearer-only self-approval.
- Why this approach was selected — Smallest genuinely secure design that satisfies independent human verification for registered accounts, reuses existing PostgreSQL CHECK/RLS constraints verbatim, adds zero dependencies and zero migrations, and avoids any security shortcut before the deadline.
- Why other approaches were rejected — WebAuthn/OAuth pairing requires multi-day schema/RP/recovery work; elicitation cannot anchor credentials independently; evaluation self-approval violates `DEC-053`.
- Advantages — Complete end-to-end UI + backend high-value approval, single-use atomic approval bound to full snapshot/cart/version/address/profile/amount/expiry, safe rejection preserving cart, zero secrets in URLs or React state.
- Disadvantages — Evaluation bearer-only MCP clients remain unable to self-approve above INR `2,000` (`K23`, `K28`). Password reauth proves credential control rather than visual attestation.
- Trade-offs and security implications — Evaluation bearers receive `403 REAUTHENTICATION_REQUIRED` on all three routes. A bearer cannot pair or bind itself to a registered user. Live real-Supabase `/approve` verification still requires owner interactive participation.
- Affected files — `packages/shared/src/checkout.ts`, `packages/commerce/src/checkout/service.ts`, `apps/server/src/orders.ts`, `apps/web/src/app/(account)/approve/page.tsx`, `apps/web/src/app/(account)/profile/page.tsx`, `tests/checkout-fixture.ts`, `tests/high-value-approval.test.ts`
- Verification method — `npm.cmd run verify` (`330/330` tests including `high-value-approval.test.ts`, Next.js `/approve` build), `db:migrate:status`/`db:verify`/`test:runtime`, live `46171` (`unauth [401,401,401]`, `evalBearer [403,403,403]`).
- Related decisions — DEC-046, DEC-049, DEC-053, DEC-070

## DEC-087 · Split browser approval proof schema and preserve fail-closed evaluation boundary

- Decision ID — DEC-087
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: Extra High)
- Development phase — 6B-2C
- Status — Accepted
- Problem — Express must validate `{ previewId, amount, email, password }`, strip credentials before calling `@twiggy/commerce`, and return clear actionable guidance when evaluation bearer-only MCP hosts hit `HIGH_VALUE_APPROVAL_REQUIRED`.
- Context — Initial `approvePending` parsed `browserApprovalInput` after `email`/`password` were stripped, causing `409 INVALID_APPROVAL` until caught by `tests/high-value-approval.test.ts`.
- Selected approach — Split `browserApprovalProofInput` (`{ previewId, amount }`) from `browserApprovalInput` (`browserApprovalProofInput.extend(loginSchema.shape)`), matching the existing `approvalInput` / `reauthenticationInput` pattern. Update `HIGH_VALUE_APPROVAL_REQUIRED` and `preview_order` `confirmationInstructions` to reference `/approve` for registered users while explicitly stating evaluation bearer connections cannot self-approve. Preserve exact **8** MCP tools and zero evaluator bypasses.
- Alternatives considered — Passing raw credentials into `@twiggy/commerce`, relaxing strict schema validation, or adding a mandatory 9th MCP approval tool.
- Why this approach was selected — Keeps credentials strictly in the Express auth adapter boundary, preserves strict Zod validation, and gives hosts clear honest error guidance without altering the 8-tool MCP contract.
- Why other approaches were rejected — Credentials do not belong in commerce services; extra tools break contract simplicity; evaluator bypasses violate `DEC-053`.
- Advantages — Clean separation of concerns, zero secret leakage into commerce layer, consistent Zod schema design.
- Disadvantages — None beyond the intentional fail-closed evaluation-bearer limitation.
- Trade-offs and security implications — Forged flags (`approved`, `highValueApproved`, `confirmedTwice`, `skipApproval`, `requiresHighValueApproval`) remain rejected before dispatch on both REST and MCP.
- Affected files — `packages/shared/src/checkout.ts`, `packages/commerce/src/checkout/service.ts`, `apps/server/src/mcp/{results,checkout}.ts`, `tests/high-value-approval.test.ts`
- Verification method — `npm.cmd run verify` (`330/330`), live `46171` `test:mcp` & `test:mcp:checkout`.
- Related decisions — DEC-053, DEC-078, DEC-080, DEC-086

## DEC-088 · Remove duplicate IST suffix and raw UTC expiry from customer approval UI

- Decision ID — DEC-088
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2C
- Status — Accepted
- Problem — Owner testing on `/approve` observed `"25 Dec 2026, 11:42 IST IST"` and raw UTC ISO timestamps inside customer-facing warning copy.
- Context — `formatCustomerTime()` in `packages/shared/src/time.ts` uses `Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", timeZoneName: "short" })`, which already appends `IST`. `/approve` appended `" IST"` again in three places and printed `({state.expiresAt})`.
- Selected approach — Remove all three appended `" IST"` suffixes and the raw `({state.expiresAt})` text in `apps/web/src/app/(account)/approve/page.tsx`, relying solely on `formatCustomerTime()`. Keep UTC `timestamptz(3)` storage and ISO 8601 `Z` API serialization unchanged.
- Alternatives considered — Stripping `timeZoneName` from `formatCustomerTime()` or adding fixed `+05:30` offset math.
- Why this approach was selected — Keeps one authoritative timezone formatter across the whole app with proper IANA `Asia/Kolkata` handling and zero offset hacks.
- Why other approaches were rejected — Stripping `timeZoneName` forces every caller to remember to append `"IST"`; fixed offsets ignore standard IANA conventions.
- Advantages — Single clean `IST` label, zero raw UTC clutter in customer prose, zero API contract breaks.
- Disadvantages — None.
- Trade-offs and security implications — Display-only change; expiry checks continue comparing UTC instants server-side.
- Affected files — `apps/web/src/app/(account)/approve/page.tsx`, `tests/serviceability-time.test.ts`
- Verification method — `tests/serviceability-time.test.ts` (single `IST` label, exact IST conversion, midnight rollover, static source guard) + Next.js build.
- Related decisions — DEC-065, DEC-086

## DEC-089 · Dataset-grounded 50 km city delivery serviceability policy

- Decision ID — DEC-089
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2C
- Status — Accepted
- Problem — Owner testing revealed a registered profile with city `"Bengaluru"` and coordinates from another unsupported city yielded `4,360` travel minutes (~`1,453 km`) instead of failing serviceability.
- Context — Geographic analysis of all `120` restaurants in `data/restaurants.json` shows max distance from each city centre is `12.23 km` (Chennai; Bengaluru `10.29`, Mumbai `12.01`, Delhi `8.90`, Hyderabad `11.34`, Pune `8.87`), while minimum inter-city centre distance is `121.3 km` (Mumbai–Pune).
- Selected approach — Add browser-safe `packages/shared/src/location.ts` exporting `cityCentres` (single source reused by `apps/server/src/auth/tokens.ts`), `DEFAULT_CITY_SERVICE_RADIUS_KM = 50`, `isValidCoordinates`, `haversineDistanceKm`, and `isServiceableCityLocation`. Add `readServiceRadiusKm()` (`MAX_SERVICE_RADIUS_KM`, bounds `1..200`) in `packages/commerce/src/policy.ts`. Return `422 DELIVERY_LOCATION_UNSERVICEABLE` on `PATCH /api/profile` (invalid new coords; recovering invalid saved addresses still succeeds), `catalogue()`, cart mutations (`add`/`set`/`replace`), and checkout `preview`/`place`. Mark stale unserviceable carts `etaMinutes: null`, `checkoutEligible: false` while still allowing `remove`/`clear`. Also reject restaurants beyond `radiusKm` during cart delivery calculation. Zero external geocoding or paid dependencies.
- Alternatives considered — Hardcoding tight `15 km` radius, trusting city string only, calling external geocoding APIs, or silently overwriting user addresses.
- Why this approach was selected — `50 km` is `> 4×` the farthest dataset restaurant (`12.23 km`) and `< 0.5×` the closest inter-city gap (`121.3 km`), preserving all 6 cities, evaluation defaults, and metro suburbs while deterministically rejecting mismatched/unsupported cities.
- Why other approaches were rejected — Tight `15 km` risks rejecting legitimate suburbs; external geocoding adds cost/latency/keys; silent address rewriting violates user consent.
- Advantages — Shared single source of truth, zero new deps, zero migrations, full recovery path for invalid saved addresses.
- Disadvantages — Circular city-radius approximation rather than real municipal boundaries (future Phase 8 map picker / optional geolocation can improve UX).
- Trade-offs and security implications — Prevents unrealistic ETA/fee calculations and out-of-area orders across REST, cart, checkout, and MCP (`results.ts`). Does not modify existing historical order snapshots or datasets.
- Affected files — `packages/shared/src/{location,index}.ts`, `packages/commerce/src/{policy,index,cart/validation,cart/pricing}.ts`, `apps/server/src/{auth/routes,auth/tokens,mcp/results}.ts`, `tests/{checkout-fixture,checkout,commerce,mcp-checkout,mcp-commerce,serviceability-time}.test.ts`
- Verification method — `tests/serviceability-time.test.ts` (all 6 centres, all 120 real dataset restaurants, invalid/mismatched/unsupported coords, recovery, removal, env bounds) + `npm.cmd run verify` (`334/334`).
- Related decisions — DEC-029, DEC-034, DEC-046, DEC-086

## DEC-090 · Recommended Phase 7A server-side registered-user MCP delegation architecture

- Decision ID — DEC-090
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 6B-2C (architecture preparation for 7A)
- Status — Proposed
- Problem — Phase 7 Genie must invoke the existing 8 MCP tools using the **same** authenticated registered user's identity, profile, cart, and order history without creating a separate evaluation identity and without exposing Supabase JWTs or credentials to Gemini.
- Context — Today `/mcp` accepts opaque evaluation bearers only (`DEC-067`), while registered users authenticate via HttpOnly `tg_access`/`tg_refresh` cookies.
- Selected approach (recommended for Phase 7A) — Issue a **short-lived (e.g., 5 min), opaque, SHA-256-hashed, audience-scoped (`mcp:twiggy`), revocable delegation token** server-side inside the Genie API route for the verified registered browser session (stored in a small additive `mcp_delegations` table with RLS, `userId`, `scope`, `expiresAt`, `revokedAt`). Bind MCP requests to `aud="mcp:twiggy"`, keep the token strictly inside the trusted server-side MCP client (never sent to the browser or Gemini prompt/history), immediately revoke when the chat turn ends or user logs out, and preserve the existing `tg_eval_` bearer contract for automated evaluations. Do **not** let delegation tokens bypass `/approve` high-value reauthentication (`> INR 2,000`).
- Alternatives considered — Forwarding raw Supabase JWTs to `/mcp` or Gemini, minting a temporary `tg_eval_` identity per registered user, or bypassing `/mcp` altogether.
- Why this approach was selected — Keeps one identity, cart, and order history per registered user, avoids custom OAuth AS complexity, prevents long-lived credential exposure, and retains immediate revocation and strict RLS.
- Why other approaches were rejected — Minting `tg_eval_` splits user state across two identities; forwarding raw Supabase JWTs widens blast radius and leaks session tokens; bypassing `/mcp` violates the hackathon MCP contract.
- Advantages — Clean least-privilege boundary, zero model-visible secrets, preserves existing 8-tool MCP contract and eval flow.
- Disadvantages — Requires one small additive migration and security review in Phase 7A.
- Trade-offs and security implications — Delegation tokens authorize tool calls only — high-value approval (`> INR 2,000`) still requires `/approve` fresh password reauthentication.
- Affected files — Documentation only (`docs/DECISION.md`, `docs/AUTHENTICATION.md`, `docs/MCP.md`, `docs/HANDOFF.md`, `docs/DEVELOPMENT_PLAN.md`)
- Verification method — Design proposal only; not implemented in Phase 6B-2C.
- Related decisions — DEC-053, DEC-067, DEC-070, DEC-086

## DEC-091 · Vercel AI SDK v7 and direct Google Gemini provider selection

- Decision ID — DEC-091
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7A
- Status — Accepted
- Problem — Integrate Google Gemini (`gemini-3.1-flash-lite`) with official MCP client execution on Node `22.23.2` and Zod `4.6.7` without requiring a Vercel AI Gateway account.
- Context — Live npm metadata confirmed `ai@7.1.20` and `@ai-sdk/google@4.0.149` share exact `@ai-sdk/provider@4.0.43` / `@ai-sdk/provider-utils@5.0.99`, require Node `>=22`, and accept Zod `^3.25.76 || ^4.1.8`. `@modelcontextprotocol/client@2.6.0` is already pinned in root devDependencies.
- Selected approach — Install exact `ai@7.1.20`, `@ai-sdk/google@4.0.149`, and `@modelcontextprotocol/client@2.6.0` in `apps/server/package.json` (`--save-exact --no-fund --strict-peer-deps`). Use `createGoogleGenerativeAI({ apiKey })`, `generateText({ instructions, stopWhen: isStepCount(maxSteps), ... })`, and `jsonSchema()`. Default `GEMINI_MODEL` to `gemini-3.1-flash-lite`.
- Alternatives considered — AI SDK v6 (`ai@6.0.353`), raw `@google/genai` SDK, or routing through Vercel AI Gateway.
- Why this approach was selected — Latest stable v7/v4 pair natively supports Zod 4, `gemini-3.1-flash-lite`, streaming evolution in Phase 7B, direct API key authentication without AI Gateway, and `0` npm audit vulnerabilities.
- Why other approaches were rejected — AI Gateway adds an unnecessary external account/proxy dependency; raw provider SDK duplicates multi-step tool loop and future streaming abstractions; v6 lags current docs and fixes.
- Advantages — Direct Gemini API calls, strict TypeScript types, zero vulnerabilities, clean path to `streamText` in Phase 7B.
- Disadvantages — Uses v7 renamed helpers (`instructions`, `isStepCount`, `totalUsage`).
- Trade-offs and security implications — `GOOGLE_GENERATIVE_AI_API_KEY` stays strictly server-side (`loadRootEnvFallback` without overriding shell env).
- Affected files — `apps/server/package.json`, `package-lock.json`, `apps/server/src/agent/{config,service}.ts`
- Verification method — `npm audit` (`0` vulnerabilities), `tsc`, `build`, `tests/agent.test.ts`, and live `scripts/verify-agent.mjs`.
- Related decisions — DEC-009, DEC-010, DEC-066

## DEC-092 · Short-lived digest-only registered-user MCP delegation table (prepared locally)

- Decision ID — DEC-092
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7A
- Status — Accepted (hardened and deployed 2026-12-25 with owner authorization)
- Problem — Implement `DEC-090` so registered users retain their real profile/cart/order history across `/mcp` without minting evaluation identities, exposing raw Supabase JWTs, or deploying unapproved hosted DB migrations.
- Context — Hosted Supabase previously ran 7 applied migrations (11 RLS tables checked by `client.ts`).
- Selected approach — Add `apps/server/src/auth/delegation.ts` (`tg_del_`, SHA-256 digest only, `audience='mcp:twiggy'`, `scope=['mcp:tools']`, `30–600s` TTL, immediate per-turn revocation + best-effort logout revocation), update `mcpPrincipal()` in `auth/routes.ts` and `mcp/http.ts`, harden and deploy `20261225000100_mcp_delegations/migration.sql` (strict `scope = ARRAY['mcp:tools']`, DB-level `users.kind = 'registered' AND active = true` in `issue_delegation`, ownership/digest in both `USING` and `WITH CHECK` of `revoke_delegation`), update `client.ts` (`=12` RLS tables) and `scripts/verify-runtime.mjs`. Refuse `tg_del_` on all REST endpoints (`401`).
- Alternatives considered — Deploying migration without explicit owner approval, minting `tg_eval_` per registered user, or forwarding raw Supabase JWTs to `/mcp`.
- Why this approach was selected — Respects the explicit migration-authorization boundary, enforces strict audience separation (`tg_del_` works ONLY on `/mcp`), and leaves existing hosted checks green.
- Why other approaches were rejected — Unapproved deployment violates instructions; `tg_eval_` splits user identity/history; forwarding JWTs widens credential exposure.
- Advantages — Complete production code + unit/HTTP isolation tests ready to activate immediately upon migration approval.
- Disadvantages — Registered-user live chat returns `503 DELEGATION_MIGRATION_REQUIRED` until `20261225000100_mcp_delegations` is authorized and applied (`K33`).
- Trade-offs and security implications — High-value approvals (`/api/orders/approvals/*`) continue refusing all bearer tokens.
- Affected files — `packages/database/prisma/schema.prisma`, `packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql`, `apps/server/src/auth/{delegation,routes}.ts`, `apps/server/src/mcp/http.ts`
- Verification method — `tests/agent.test.ts` (registered delegation, expiry, audience, scope, revocation, cross-user isolation, `401` on REST/approvals, `P2021` safe fail-closed) + `db:migrate:status` showing pending migration only.
- Related decisions — DEC-053, DEC-067, DEC-086, DEC-090

## DEC-093 · Deterministic server-side blocking of consequential MCP tools in Phase 7A

- Decision ID — DEC-093
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7A
- Status — Accepted
- Problem — Phase 7A must discover all 8 MCP tools without allowing Gemini to autonomously place or cancel orders before the complete interactive confirmation workflow exists.
- Context — Prompt instructions alone cannot guarantee an LLM never invokes `place_order` or `cancel_order` under prompt injection or ambiguity.
- Selected approach — Discover and validate all 8 tools via `connectTwiggyMcpClient()`, expose all 8 declarations to Gemini, and intercept `place_order` and `cancel_order` inside `checkToolAuthorization()` **before** dispatching `tools/call` to `/mcp`, returning structured blocked responses and recording them in `blockedActions` and `toolCalls` (`status: "blocked"`).
- Alternatives considered — Hiding `place_order`/`cancel_order` from `tools/list`, or relying solely on system prompt instructions.
- Why this approach was selected — Satisfies full 8-tool discovery validation while guaranteeing zero autonomous order placement or cancellation at the code layer.
- Why other approaches were rejected — Prompt-only enforcement fails under adversarial text; skipping discovery breaks full contract validation.
- Advantages — Auditable deterministic refusal, zero accidental orders during Phase 7A, clean unlock point for Phase 7B/8 confirmation UI.
- Disadvantages — Users cannot complete placement/cancellation via chat until Phase 7B/8 wires trusted confirmation.
- Trade-offs and security implications — Even `preview_order` strips raw `confirmationId` (`[HELD_SERVER_SIDE]`) before returning data to Gemini.
- Affected files — `apps/server/src/agent/{guardrails,service}.ts`, `tests/agent.test.ts`
- Verification method — `tests/agent.test.ts` proves `fakeMcp.callTool` is never called for `place_order`/`cancel_order` even when the model invokes both; live `scripts/verify-agent.mjs` creates `0` orders.
- Related decisions — DEC-053, DEC-078, DEC-084, DEC-086

## DEC-094 · Untrusted data envelope and Gemini-portable JSON Schema normalization

- Decision ID — DEC-094
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7A
- Status — Accepted
- Problem — Defend against prompt injections inside catalogue text and prevent JSON Schema 2020-12 compatibility errors (`$schema`, `additionalProperties`, nullable `type: ["T","null"]`) in Gemini tool declarations (`K29`).
- Context — `docs/MCP.md` flagged nullable warnings for Phase 7 adapter handling without altering MCP wire schemas.
- Selected approach — Wrap every tool result returned to Gemini inside `{ untrusted_data: true, ok, data, summary_text }`, apply `sanitizeToolOutputForModel()` (replacing `confirmationId`/`challengeId`/tokens with `[HELD_SERVER_SIDE]` and redacting `tg_eval_`/`tg_del_`/`AIza`/`Bearer` patterns), and run `sanitizeJsonSchemaForGemini()` on input schema copies passed to AI SDK `jsonSchema()`. Keep MCP wire schemas untouched.
- Alternatives considered — Altering MCP server `outputSchema`/`inputSchema` directly (risks breaking historical replay contracts) or forwarding raw tool JSON to Gemini.
- Why this approach was selected — Preserves 100% MCP backwards compatibility (`DEC-081`) while keeping Gemini declarations portable and explicitly flagging retrieved data as untrusted.
- Why other approaches were rejected — Changing MCP wire schemas breaks Phase 6B compatibility; raw forwarding leaks private fields.
- Advantages — Zero MCP regression, deterministic redaction, clean Gemini tool-calling compatibility verified live.
- Disadvantages — Output sanitization adds minor recursive object walk overhead (negligible vs Frankfurt RTT).
- Trade-offs and security implications — System instructions + envelope + deterministic tool blocks provide defense in depth.
- Affected files — `apps/server/src/agent/{guardrails,prompt,service}.ts`, `tests/agent.test.ts`
- Verification method — `tests/agent.test.ts` (redaction, schema normalization, hostile prompt-injection payload) + live Hinglish regression.
- Related decisions — DEC-074, DEC-081, DEC-083

## DEC-095 · Hybrid owner-scoped conversation persistence and server-side ConfirmationVault

- Decision ID — DEC-095
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7B
- Status — Accepted (migration `20261225000200_agent_conversations` awaiting owner deploy authorization)
- Problem — Phase 7B requires multi-turn conversation persistence for both registered and evaluation users while keeping raw preview `confirmationId` values out of PostgreSQL plaintext, model context, and browser responses, without deploying an unauthorized hosted migration.
- Context — Hosted Supabase currently runs 8 applied migrations (`14` RLS tables).
- Selected approach — Add `model AgentConversation` and `model AgentMessage` plus local additive migration `20261225000200_agent_conversations/migration.sql` (strict owner RLS, `twiggy_runtime` least-privilege grants). Implement `createHybridConversationStore()` falling back strictly on `P2021`/`42P01` to an owner-isolated, bounded process-local store (`persistence: "memory_fallback"`). Store only `confirmationDigest` (SHA-256) in conversation context and keep raw `confirmationId` inside an expiring server-side `ConfirmationVault`.
- Alternatives considered — Deploying the migration without explicit owner approval, persisting raw `confirmationId` in JSONB, or blocking all Phase 7B work until migration approval.
- Why this approach was selected — Respects the migration-authorization boundary, enables complete live testing of multi-turn & streaming flows immediately, exposes persistence mode honestly, and never persists plaintext capabilities.
- Why other approaches were rejected — Unapproved deploy violates instructions; plaintext `confirmationId` widens DB blast radius.
- Advantages — Zero secrets in DB, clean switch to durable Postgres upon authorized deploy, strict cross-user & cross-conversation isolation.
- Disadvantages — Process-local fallback and `ConfirmationVault` do not survive server restarts until durable Postgres migration / encrypted storage is deployed.
- Trade-offs and security implications — `client.ts` RLS count remains `=12` until `20261225000200_agent_conversations` is authorized and applied.
- Affected files — `packages/database/prisma/schema.prisma`, `packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql`, `packages/shared/src/agent.ts`, `apps/server/src/agent/conversations.ts`
- Verification method — `tests/agent-phase7bc.test.ts` (cross-user, multi-conversation, vault stripping) + live `scripts/verify-agent-phase7bc.mjs`.
- Related decisions — DEC-078, DEC-090, DEC-092

## DEC-096 · Deterministic English/Hindi/Hinglish confirmation state machine with mutex and stable keys

- Decision ID — DEC-096
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7B
- Status — Accepted
- Problem — Allow real `place_order` and `cancel_order` execution through MCP **only** after explicit subsequent user confirmation without granting Gemini self-authorization or allowing double-clicks/races/injections.
- Context — Prompt instructions alone cannot prevent autonomous or injected consequential calls; `"order kar do"` requests a preview rather than confirming one.
- Selected approach — Keep `place_order` and `cancel_order` deterministically blocked in `checkToolAuthorization()` when invoked by Gemini. Implement `classifyCheckoutConfirmation()`, `classifyCancellationConfirmation()`, `withConversationLock(userId:convId)`, and deterministic `chk-`/`cnl-` SHA-256 idempotency keys in `apps/server/src/agent/authorization.ts`. Require exact 1 valid unexpired pending target + unambiguous affirmative (rejecting negative, conditional, question, dual-pending, and injection phrases; explicitly excluding `"order kar do"` from confirmation). Guard stale/duplicate affirmatives when no preview exists.
- Alternatives considered — Letting Gemini decide when the user confirmed, trusting model booleans, or accepting chat text as high-value approval proof.
- Why this approach was selected — Guarantees backend authority, eliminates concurrent duplicate placement races, preserves `/approve` high-value enforcement (`> INR 2,000`), and catches `"order kar do"` vs confirmation cleanly.
- Why other approaches were rejected — Model-decided confirmation fails under injection and ambiguity; chat text cannot prove independent authentication.
- Advantages — Zero unauthorized mutations, zero LLM cost on negative/cancel-preview/duplicate turns, exact idempotent retries.
- Disadvantages — Users with unusual affirmative phrasing must restate clearly (safer fail-closed default).
- Trade-offs and security implications — Evaluation bearer-only sessions stay fail-closed above INR `2,000`.
- Affected files — `apps/server/src/agent/{authorization,service}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — `tests/agent-phase7bc.test.ts` (affirmative/negative/conditional/injection matrix, `"order kar do"` regression, concurrent confirmations, dual-pending, high-value `2001` boundary, cancel confirmation).
- Related decisions — DEC-053, DEC-084, DEC-086, DEC-093

## DEC-097 · Typed SSE streaming endpoint preserving non-streaming compatibility

- Decision ID — DEC-097
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7C
- Status — Accepted
- Problem — Deliver real-time assistant text deltas, genuine tool activity traces, and typed workflow events (`checkout_preview`, `confirmation_required`, `high_value_approval_required`, `order_placed`, `order_cancelled`) for the upcoming Phase 8 Next.js UI without exposing hidden reasoning or breaking `POST /api/agent/chat`.
- Context — `ai@7.1.20` `streamText()` emits `fullStream` parts including `text-delta` (`part.text`) alongside reasoning/thought-signature parts.
- Selected approach — Add `POST /api/agent/chat/stream` emitting validated `agentStreamEventSchema` SSE frames (`data: <JSON>\n\n`, `Cache-Control: no-cache, no-store, no-transform`, `X-Accel-Buffering: no`). Consume only `part.type === "text-delta"` (explicitly dropping reasoning/thought signatures), emit genuine tool events from the execution wrapper, measure `ttftMs`, handle disconnects via `AbortController`, never auto-replay mutations, and keep `POST /api/agent/chat` 100% backwards-compatible.
- Alternatives considered — WebSockets (heavier, unneeded for unidirectional turn streaming), custom binary protocol, or replacing `POST /api/agent/chat`.
- Why this approach was selected — Standard SSE works natively with Next.js `fetch` + `ReadableStream` and zero extra dependencies while keeping Phase 7A clients working.
- Why other approaches were rejected — WebSockets complicate auth/proxy handling; dropping `/chat` breaks existing integrations.
- Advantages — Strict Zod discriminated union shared with `apps/web`, genuine tool timing, zero reasoning/secret leakage.
- Disadvantages — Clients must handle SSE frame parsing via `fetch` (needed for POST + auth cookies anyway).
- Trade-offs and security implications — No automatic mutation replay on stream disconnect.
- Affected files — `packages/shared/src/agent.ts`, `apps/server/src/agent/{service,routes,guardrails}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — `tests/agent-phase7bc.test.ts` SSE ordering & Zod validation + live `scripts/verify-agent-phase7bc.mjs` Scenario A.
- Related decisions — DEC-091, DEC-094

## DEC-098 · Safe K30 context and token optimizations without caching auth

- Decision ID — DEC-098
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7B / 7C
- Status — Accepted
- Problem — Phase 7A registered baseline used `8,432` tokens (`totalMs: 11,511`, `mcpMs: 6,961`), partly from duplicated `summary_text` + JSON `data` in tool responses and verbose system instructions.
- Context — Auth/revocation checks must NEVER be cached across users or stale requests.
- Selected approach — Omit duplicated `summary_text` when structured `data` is returned to Gemini, tighten `GENIE_SYSTEM_INSTRUCTIONS` while keeping every safety rule, bound injected history to `12` recent messages + compact structured recommendation/cart/order notes, and track `ttftMs`, `geminiMs`, `mcpMs`, and per-tool `durationMs`. Keep MCP clients strictly per-user/per-turn and auth uncached.
- Alternatives considered — Caching MCP clients across users or caching auth lookups (rejected — risks cross-user leakage or stale revocation).
- Why this approach was selected — Reduces prompt token overhead cleanly with zero security trade-off.
- Why other approaches were rejected — Cross-user/auth caching violates strict isolation and immediate revocation.
- Advantages — Smaller per-turn token growth across multi-turn conversations; honest `K30` telemetry.
- Disadvantages — Frankfurt session-pooler RTTs still dominate `mcpMs`.
- Trade-offs and security implications — Zero auth weakening; correctness prioritized over latency.
- Affected files — `apps/server/src/agent/{prompt,service,authorization}.ts`
- Verification method — Compare `K30` before/after token counts and timings from live `scripts/verify-agent-phase7bc.mjs`.
- Related decisions — DEC-071, DEC-076, DEC-091

## DEC-099 · Harden and deploy `20261225000200_agent_conversations` with production fail-closed storage

- Decision ID — DEC-099
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7B
- Status — Accepted (deployed 2026-12-25 with owner authorization)
- Problem — Enable durable PostgreSQL conversation persistence across restarts while ensuring production never silently falls back to process-local memory and DB constraints block leaked secrets.
- Context — Owner authorized deploying `20261225000200_agent_conversations` after full SQL review (`8/8` applied, exact `1` pending).
- Selected approach — Harden SQL before deploy (explicit `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies checking `users.active = true` on insert, `"userId"` FK on `agent_messages`, JSONB type/size CHECKs, regex CHECKs rejecting plaintext `"confirmationId":`, `tg_eval_`/`tg_del_`, and `AIza...`), deploy (`9/9` matching LF checksums, SHA-256 `f0b19bfa6a1e959d6158bba966057b7e0ffb2be6bd8092183969b250322ec6e7`), raise `client.ts` RLS check `12 → 14`, expand `scripts/verify-runtime.mjs`, and pass `allowMemoryFallback: config.NODE_ENV !== "production"` explicitly so production throws `503 CONVERSATION_STORAGE_UNAVAILABLE`.
- Alternatives considered — Keeping silent `memory_fallback` in production or leaving JSONB unconstrained.
- Why this approach was selected — Fails closed in production, enforces defense-in-depth at the DB layer, and keeps dev ergonomics honest.
- Why other approaches were rejected — Silent memory fallback loses state and masks outages in production.
- Advantages — Verified restart durability (`PASS_RESTART_PERSISTENCE`), zero secret persistence at SQL layer.
- Disadvantages — Process-local `ConfirmationVault` still resets on restart (safely requiring a fresh preview).
- Trade-offs and security implications — `withConversationLock` stays an optimization layer; distributed safety is enforced by PostgreSQL `order_previews`/`orders`/`idempotency_records`.
- Affected files — `packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql`, `packages/database/src/client.ts`, `scripts/verify-runtime.mjs`, `apps/server/src/agent/conversations.ts`, `apps/server/src/{app,runtime}.ts`
- Verification method — `db:migrate:status`, `db:verify`, `test:runtime`, `PASS_RESTART_PERSISTENCE` (`46178`), live `46177` `persistence: "postgres"`.
- Related decisions — DEC-095

## DEC-100 · Structured recommendation reconciliation and deterministic ordinal resolution

- Decision ID — DEC-100
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7B / 7C
- Status — Accepted
- Problem — In Phase 7B live Scenario A, Gemini could reorder or omit dish IDs from prose (`hasD2114: false`), creating a risk that ordinal references (`"pehla wala"`, `"dusra wala"`, `"last option"`) mismatch what the customer saw.
- Context — Relying solely on raw MCP ordering fails when the LLM filters or reorders its numbered reply.
- Selected approach — Add structured `recommendations` array to `AgentChatResponse`, `AgentConversationDetail`, and a new `recommendations` SSE event. Implement `reconcileRecommendationsWithReply()` (aligning stored ranks `1..N` to the exact appearance order of cited `D####` IDs in Gemini's reply, falling back to canonical MCP order only when no IDs are cited) and `resolveOrdinalReference()` (mapping English/Hindi/Hinglish ordinals and flagging empty/out-of-range ordinals as `ambiguous` for clarification).
- Alternatives considered — Blindly trusting raw MCP ordering or trusting Gemini's memory alone.
- Why this approach was selected — Keeps UI, server state, and ordinal resolution locked to one authoritative ordered list.
- Why other approaches were rejected — Raw MCP order mismatches reordered prose; model memory hallucinates IDs.
- Advantages — Verified live Scenario A (`recommendationIds: ["1:D2114","2:D2421","3:D1815","4:D0618"]`, `hasD2114InReply: true`) + unit regressions for reorder/omission/out-of-range.
- Disadvantages — None.
- Trade-offs and security implications — Display labels remain untrusted; IDs stay authoritative.
- Affected files — `packages/shared/src/agent.ts`, `apps/server/src/agent/{authorization,prompt,service}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — `tests/agent-phase7bc.test.ts` + live `scripts/verify-agent-phase7bc.mjs` (`46177`).
- Related decisions — DEC-095, DEC-096, DEC-097

## DEC-101 · Eliminate wasted add_to_cart validation retry and add granular phase timing telemetry

- Decision ID — DEC-101
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7C
- Status — Accepted
- Problem — Live Scenario C (`"Make it two."`) used `12,850` tokens (`2` tool calls) because Gemini sent a disallowed field with `action: "set"`, and aggregate timings hid conversation persistence vs MCP discovery overhead.
- Context — `editInput.refine` disallows `diet`/`excludeAllergens`/`maxTotal` on `set`/`remove`/`clear`.
- Selected approach — Add concise one-line `add_to_cart` schema guidance to `GENIE_SYSTEM_INSTRUCTIONS` and emit granular `convLoadMs`, `convSaveMs`, `delegationMs`, `mcpConnectMs`, `mcpToolMs`, `geminiMs`, `mcpMs`, `ttftMs`, and `totalMs` inside `agentTimingsSchema`.
- Alternatives considered — Relaxing strict `editInput` validation (rejected — weakens safety contract).
- Why this approach was selected — Eliminated the wasted retry cleanly without loosening validation or caching auth.
- Why other approaches were rejected — Relaxing schemas permits ambiguous edits.
- Advantages — Scenario C dropped **`12,850 → 8,675` tokens (`-32.5%`)**, `2 → 1` tool calls, `geminiMs: 4470 → 2077` (`-53.5%`), and surfaced `convSaveMs` (`~5.1–6.5s`, 3 sequential DB transactions) as the top future optimization target.
- Disadvantages — None.
- Trade-offs and security implications — Zero auth, RLS, or schema weakening.
- Affected files — `packages/shared/src/agent.ts`, `apps/server/src/agent/{prompt,service}.ts`
- Verification method — Live `scripts/verify-agent-phase7bc.mjs` (`46177`).
- Related decisions — DEC-098

## DEC-102 · Atomic conversation saveTurn, combined RLS lock RTTs, immutable MCP schema reuse, and deterministic quantity fast-path

- Decision ID — DEC-102
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7C
- Status — Accepted
- Problem — Owner-performed registered-user browser Test 4 (`"Make it two."`) hit HTTP `504 AGENT_TIMEOUT` (`60,000 ms`, cart stayed `v3`, INR `272`, qty `1`, explicit budget `300`). Stage profiling against hosted `eu-central-1` PostgreSQL (`179 ms` RTT, `1,436 ms` cold connect) revealed sequential redundant round trips (`convSaveMs: 4.8–5.2s` across 3 transactions, double `conversations.get()` on uncontended locks, `3` lock statements in `locked()`, `2` `set_config` calls in `delegation.issue()`, repeated `tools/list` in `mcpConnectMs: 2.7–2.9s`) plus no deterministic stop on repeated failed calls or terminal business rejections (`EXPLICIT_BUDGET_EXCEEDED`).
- Context — Preserves live authentication, delegation revocation, RLS, lock order (`1` before `2`), and genuine MCP execution on every request.
- Selected approach — Add single-transaction `saveTurn()` in `conversations.ts`; use `$executeRaw` (required because `pg_advisory_xact_lock` returns `void`) to combine `set_config` + locks in `transaction.ts` and `saveTurn()`; combine `set_config` calls in `delegation.ts`; skip redundant `conversations.get()` when the conversation lock is uncontended; reuse verified immutable 8-tool schemas per `mcpUrl` in `service.ts` (invalidated on `UNKNOWN_TOOL`/`MCP_INVALID_SCHEMA`, auth still runs live on every `connect`); add `parseSimpleQuantityFollowUp()` executing genuine MCP `view_cart` → `add_to_cart(action:"set")` for unambiguous single-item follow-ups (falling back to Gemini otherwise); inject per-call `agt-` idempotency keys on `add_to_cart`; block duplicate failed `(tool, args)` calls; stop immediately on `TERMINAL_BUSINESS_ERROR_CODES`; and run bounded (5s) read-only `view_cart` reconciliation via a fresh `AbortSignal` on uncertain mutation timeout while always revoking registered delegations.
- Alternatives considered — Increasing `AGENT_TIMEOUT_MS` (rejected — hides latency instead of fixing it); caching delegation or profile auth results (rejected — weakens revocation/isolation).
- Why this approach was selected — Cuts turn latency by `27–43%` (and `"Make it two."` from `19.5s`/`60s` timeout to `11.7s` with `0` Gemini tokens) without compromising security, RLS, or MCP boundaries.
- Why other approaches were rejected — Timeout inflation masks defects; auth caching breaks immediate revocation.
- Advantages — `convSaveMs`: `4.8–5.2s → 1.2–1.7s` (`-72%`); `mcpConnectMs`: `2.8–2.9s → 1.1–1.4s` (`-55%`); `T1`: `21.2s → 12.1s` (`-42.9%`); `T2`: `19.3s → 14.1s` (`-27.0%`); `T3`: `19.5s / 60s timeout → 11.7s` non-stream (`14.3s` stream), `0` tokens; `T4`: `18.4s → 11.5s` (`-37.3%`).
- Disadvantages — Single transient `AGENT_TIMEOUT` observed once on `46182` Turn 1 prior to stdout diagnostics (consistent with Gemini API or pooler stall); tracked under `K30`.
- Trade-offs and security implications — Zero weakened auth, revocation, RLS, or transaction safeguards; zero silent mutation retries.
- Affected files — `packages/commerce/src/checkout/transaction.ts`, `apps/server/src/auth/delegation.ts`, `apps/server/src/agent/{authorization,conversations,guardrails,mcp-client,service}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — `npm.cmd run verify`, `db:migrate:status`, `db:verify`, `test:runtime`, and live 4-turn non-stream/stream run on `46184`.
- Related decisions — DEC-098, DEC-101

## DEC-103 · Forbid unsupported allergen-free guarantees and enforce cross-contact disclaimers

- Decision ID — DEC-103
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7C
- Status — Accepted
- Problem — Owner-observed Gemini output described `D2114` as `"No declared allergens (dairy/peanut free)."` and live repro emitted `"Koi allergens list nahi kiye gaye hain."` without a cross-contact caveat — unsupported food safety guarantees.
- Context — Empty allergen arrays in the supplied catalogue mean only that none are listed, never guaranteed allergen-free or safe for allergies.
- Selected approach — Add strict rule `1b` to `GENIE_SYSTEM_INSTRUCTIONS` forbidding `*-free` / `allergen-free` / `allergy-safe` claims and requiring cross-contact wording, plus deterministic `sanitizeAllergenSafetyClaims()` in `guardrails.ts` invoked in `finishTurn()` (emitting a safety clarification `text_delta` if streamed text omits the caveat).
- Alternatives considered — Prompt-only guidance (rejected — models occasionally slip into `"dairy-free"` phrasing).
- Why this approach was selected — Defense-in-depth at both prompt and deterministic post-response layer for English and Hinglish.
- Why other approaches were rejected — Prompt-only lacks deterministic safety guarantees.
- Advantages — All live `46183`/`46184` replies explicitly stated cross-contact cannot be ruled out; unit tests cover English & Hinglish rewrites.
- Disadvantages — Regex sanitization cannot catch arbitrary novel paraphrases; prompt rule remains primary.
- Trade-offs and security implications — Improves customer food-safety transparency with zero latency overhead.
- Affected files — `apps/server/src/agent/{prompt,guardrails,service}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — Unit tests in `tests/agent-phase7bc.test.ts` + live `46183`/`46184` replies.
- Related decisions — DEC-094

## DEC-104 · Format customer-facing preview expiry in Asia/Kolkata IST while preserving UTC API/DB contracts

- Decision ID — DEC-104
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 7C
- Status — Accepted
- Problem — Owner Test 7 checkout preview reply exposed raw UTC ISO timestamps (`2026-...Z`) instead of readable customer-local `Asia/Kolkata` (`IST`) time.
- Context — Shared `formatCustomerTime()` already exists in `packages/shared/src/time.ts` (introduced in `DEC-088` for `/approve`) and includes a single `IST` suffix. DB storage, `AgentChatResponse.pendingCheckout.expiresAt`, and SSE event contracts must remain UTC ISO strings.
- Selected approach — Format `pendingCheckout.expiresAt` via `formatCustomerTime()` inside `buildCompactContextNote()`, replace `expiresAt` with `expiresAtDisplay` only in model-facing `preview_order` tool output, instruct Gemini in rule `6` to use `expiresAtDisplay` without duplicate `IST`, and apply `formatUtcTimestampsForCustomer()` in `finishTurn()` (also collapsing accidental `IST IST`).
- Alternatives considered — Mutating `pendingCheckout.expiresAt` in API/DB responses (rejected — breaks UTC machine-readable contracts).
- Why this approach was selected — Keeps storage and API contracts UTC while guaranteeing readable `Asia/Kolkata` (`IST`) times with no duplicate suffix in customer-facing text.
- Why other approaches were rejected — Localized strings in API/DB fields risk timezone ambiguity and break `z.iso.datetime()`.
- Advantages — Reuses existing shared utility, preserves UTC contracts, zero duplicate `IST` suffixes.
- Disadvantages — None.
- Trade-offs and security implications — None.
- Affected files — `apps/server/src/agent/{authorization,guardrails,prompt,service}.ts`, `tests/agent-phase7bc.test.ts`
- Verification method — Regression test in `tests/agent-phase7bc.test.ts` verifying `expiresAtDisplay`, context note, reply conversion, duplicate-`IST` collapse, and preserved UTC `pendingCheckout.expiresAt`.
- Related decisions — DEC-088

## DEC-105 · Zero-dependency XSS-hardened Markdown renderer and editorial warm neo-brutalism chat workspace (`/chat`)

- Decision ID — DEC-105
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 8A
- Status — Accepted
- Problem — Phase 8A required a responsive, accessible authenticated chat UI (`/chat`) consuming existing Express REST + SSE endpoints, displaying live tool activity, 1-based structured recommendation cards, persistent cart sync, and XSS-hardened Markdown without rewriting working `/login`, `/signup`, `/profile`, or `/approve` pages or adding risky dependencies.
- Context — Inspection of `apps/web/package.json` showed only `next@16.5.3`, `react@19.3.1`, `react-dom@19.3.1`, `tailwindcss@4.3.5`, and `@twiggy/shared` installed (no `shadcn/ui`, `motion`, or Markdown package). `ARCHITECTURE.md` still had an outdated diagram showing Next.js hosting the Genie agent.
- Selected approach — Update `ARCHITECTURE.md` Mermaid diagram to reflect Express hosting the Genie agent, `/api/agent/*`, `/mcp`, and Gemini. Implement a pure, zero-dependency, XSS-hardened Markdown AST parser (`apps/web/src/lib/markdown-parser.ts`) + React renderer (`apps/web/src/components/safe-markdown.tsx`) that rejects raw HTML, script/event attributes, and unsafe URL schemes (`javascript:`, `data:`, `vbscript:`, `file:`, `//`) with zero `dangerouslySetInnerHTML`. Build pure SSE/cart helpers (`apps/web/src/lib/agent-stream.ts`), browser API client (`apps/web/src/lib/agent-api.ts`) never auto-retrying streams/mutations, and modular editorial warm neo-brutalism UI components under `apps/web/src/components/chat/` using scoped CSS tokens & `prefers-reduced-motion` animations in `globals.css`.
- Alternatives considered — Adding `react-markdown` + `rehype-sanitize` + `framer-motion` (deferred — avoids unnecessary React 19 peer/bundle churn when a tight pure parser covers headings, bold/italic, lists, inline code, and safe links deterministically); calling Gemini/MCP from Next.js routes (rejected — violates implemented Express boundary).
- Why this approach was selected — Zero new dependencies, zero supply-chain surface, 100% deterministic XSS protection, clean Vitest coverage without `jsdom`, full compatibility with React 19.3.1 / Next.js 16.5.3, and zero regressions on existing account pages.
- Why other approaches were rejected — Extra libraries add peer risk and bundle weight without needed features in Phase 8A.
- Advantages — Fast static build, strict WCAG AA contrast (`#FCFBF2`/`#FFFFFF`/`#141414`/`#E5E4DA`/`#EED8FF`/`#F9A83B`/`#1652F0`), `formatCustomerTime()` IST formatting everywhere, clean handling of both full REST `GET /api/cart` and compact MCP `cart_updated` payloads.
- Disadvantages — Markdown subset excludes tables/images/code fences by design (sufficient for chat replies; can extend safely later if needed).
- Trade-offs and security implications — Strengthens XSS defense with zero `dangerouslySetInnerHTML`; never auto-replays disconnected turns or mutations.
- Affected files — `ARCHITECTURE.md`, `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`, `apps/web/src/app/chat/page.tsx`, `apps/web/src/lib/{markdown-parser,agent-stream,agent-api}.ts`, `apps/web/src/components/safe-markdown.tsx`, `apps/web/src/components/chat/{chat-workspace,conversation-sidebar,recommendation-cards,cart-panel,tool-status-pill}.tsx`, `tests/web-phase8a.test.ts`
- Verification method — `npm.cmd run verify` (`tests/web-phase8a.test.ts` + Next.js 16.5.3 build).
- Related decisions — DEC-088, DEC-103, DEC-104

## DEC-106 · In-chat confirmation cards delegating authority to backend & `@playwright/test@1.66.1` for G1 E2E

- Decision ID — DEC-106
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 8B
- Status — Accepted
- Problem — Phase 8B needed explicit in-chat checkout preview & cancellation confirmation UI, smooth high-value `/approve` handoff/return, and headless Playwright E2E coverage across all four `DEVELOPMENT_PLAN.md` G1 acceptance gates without weakening backend authorization or breaking Vitest.
- Context — `@playwright/test@1.66.1` supports `node >= 20` (compatible with Node `22.23.2` and Next.js `16.5.3`) with `0` audit vulnerabilities.
- Selected approach — Add `CheckoutPreviewCard` and `CancellationConfirmCard` (`apps/web/src/components/chat/checkout-preview-card.tsx`) rendering server-computed totals, `formatCustomerTime()` IST expiry, and zero secrets/`confirmationId`. Action buttons (`"Confirm & place order"`, `"Cancel / Don't order"`, `"Confirm cancellation"`, `"Keep order"`) send normal unambiguous user turns through `POST /api/agent/chat/stream` so backend deterministic authorization and mutex remain the sole authority. High-value previews (`> INR 2,000`) replace direct confirmation with a `/approve` handoff link; `/approve` adds `"Back to chat"` on every state view. Install `@playwright/test@1.66.1` as root `devDependency` with `playwright.config.ts`, `test:e2e` script, and `--exclude "tests/e2e/**"` on Vitest `test` script. Mock `/api/**` routes deterministically in `tests/e2e/chat-phase8b.spec.ts` (zero Gemini calls, zero DB writes, zero live orders).
- Alternatives considered — Adding direct `POST /api/orders` button in chat (rejected — bypasses backend conversational state machine); running Playwright against live Gemini/hosted DB (rejected — consumes quota, flakes, and risks live writes).
- Why this approach was selected — Keeps security authority 100% server-side while delivering fast, repeatable, deterministic E2E verification on Windows.
- Why other approaches were rejected — Direct placement buttons widen trust surface; live E2E violates zero-order boundaries.
- Advantages — Full G1 gate coverage (`keyboard`, `390×844` mobile drawers, SSE drop recovery without auto-replay, declined preview & `/approve` handoff), zero DB/backend contract changes.
- Disadvantages — Mocked API routes do not replace live end-to-end registered-user placement/cancellation verification (kept noted under limitations).
- Trade-offs and security implications — Preserves all backend confirmation, high-value `/approve`, and MCP safeguards.
- Affected files — `package.json`, `package-lock.json`, `playwright.config.ts`, `.gitignore`, `eslint.config.mjs`, `apps/web/src/lib/agent-stream.ts`, `apps/web/src/components/chat/{checkout-preview-card,cart-panel,chat-workspace}.tsx`, `apps/web/src/app/(account)/approve/page.tsx`, `tests/e2e/chat-phase8b.spec.ts`, `tests/web-phase8a.test.ts`
- Verification method — `npm.cmd run verify` and `npm.cmd run test:e2e`.
- Related decisions — DEC-096, DEC-104, DEC-105

## DEC-107 · Owner-scoped live order-tracking SSE (`GET /api/orders/:orderId/stream`) with `Last-Event-ID` catch-up

- Decision ID — DEC-107
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 9A
- Status — Accepted
- Problem — Phase 9A required live order-tracking SSE updates (G3 in `REQUIREMENTS.md`; mapped as Phase 9A under `DEVELOPMENT_PLAN.md`) reusing `@twiggy/commerce` without new database migrations, duplicate business logic, cross-user leakage, or duplicate events on reconnect.
- Context — `lifecycle.trackOrder()` already runs in `RepeatableRead` isolation with strict owner enforcement (`404 ORDER_NOT_FOUND`), returning monotonic `sequence` (`1..5`) events. `delivery.label` and `nextTransitionAt` are internal fields that must never leak over SSE.
- Selected approach — Add `publicOrderTrackingSchema` (stripping `delivery.label` and `nextTransitionAt`) and `orderStreamEventSchema` (`snapshot`, `status_update`, `heartbeat`, `terminal`, `error`) in `packages/shared/src/lifecycle.ts`. Expose `GET /api/orders/:orderId/stream` in `apps/server/src/orders.ts`: validate ownership **before** sending SSE headers (`404` JSON on foreign/unknown), emit an immediate authoritative `snapshot` with `id: <maxSeq>`, emit missed `status_update` events strictly `> Last-Event-ID` on reconnect, poll `lifecycle.trackOrder()` on a clean bounded interval (injectable for tests), send heartbeats, close cleanly on terminal states (`DELIVERED`/`CANCELLED`) or disconnect (`clearInterval`/`clearTimeout` in `cleanup()`), and consume via `OrdersDrawer` (`apps/web/src/components/chat/orders-drawer.tsx`) with `order-stream.ts` timeline deduplication and bounded exponential reconnect backoff (max 5 attempts).
- Alternatives considered — PostgreSQL `LISTEN/NOTIFY` trigger migration (deferred — requires new migration & pool listener connection; reusing `lifecycle.trackOrder()` needs zero schema changes); unauthenticated EventSource token in query string (rejected — leaks tokens into logs).
- Why this approach was selected — Zero database migrations, zero duplicate commerce logic, strict pre-stream `404` isolation, safe `fetch` cookie/bearer auth, and deterministic `Last-Event-ID` catch-up.
- Why other approaches were rejected — Query-string tokens leak secrets; `LISTEN/NOTIFY` adds unnecessary schema/connection overhead at current scale.
- Advantages — Immediate snapshot + missed-event catch-up, zero duplicate timeline rows, automatic terminal close, strict internal-field redaction, full Vitest & Playwright coverage.
- Disadvantages — Poll loop performs one owner-scoped `RepeatableRead` read per active open stream (acceptable at demo scale; revisit if scaling to thousands of concurrent listeners).
- Trade-offs and security implications — Preserves RLS, `404` cross-user isolation, and `delivery.label`/`nextTransitionAt` stripping; never replays writes.
- Affected files — `packages/shared/src/lifecycle.ts`, `apps/server/src/orders.ts`, `apps/web/src/lib/order-stream.ts`, `apps/web/src/components/chat/{orders-drawer,conversation-sidebar,chat-workspace}.tsx`, `tests/order-stream.test.ts`, `tests/e2e/chat-phase8b.spec.ts`
- Verification method — `npm.cmd run verify` (`tests/order-stream.test.ts`) and `npm.cmd run test:e2e` (Gate 5).
- Related decisions — DEC-065, DEC-082, DEC-106

## DEC-108 · Zero-migration preference memory derived from orders with immutable reset marker and strict hard-constraint precedence

- Decision ID — DEC-108
- Date — 2026-12-25
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 9B
- Status — Accepted
- Problem — Phase 9B required owner-scoped preference memory, history, and reset (G2 in `REQUIREMENTS.md`; mapped as Phase 9B under `DEVELOPMENT_PLAN.md`) without unapproved hosted migrations, without mutating `user_profiles` safety fields or historical `orders`, and guaranteeing that explicit diet, allergen, city, and budget rules always override soft taste memory.
- Context — Existing `orders`, `order_items`, `restaurants`, `dishes`, and append-only owner-scoped `idempotency_records` (`GRANT SELECT, INSERT` under `twiggy.owner` RLS) are already deployed on hosted Supabase with no CHECK constraint restricting `operation`.
- Selected approach — Add `packages/shared/src/preferences.ts` (`PREFERENCE_RESET_OPERATION = "preferences.memory_reset"`, strict Zod response/reset schemas with `safetyPrecedence: "hard_constraints_always_override"`), `packages/commerce/src/preferences/index.ts` (`derivePreferenceMemory()`, `applyPreferenceTieBreaker()`, `formatPreferenceMemoryHint()`, and `createPreferenceMemoryService()` running `RepeatableRead` owner-scoped queries), and `apps/server/src/preferences.ts` (`GET /api/preferences/memory`, `DELETE /api/preferences/memory`, `POST /api/preferences/reset`, CSRF origin checks, strict empty reset body rejecting forged fields). Reset inserts an immutable reset marker row into `idempotency_records` (`expires = +10y`); derivation ignores `CANCELLED` orders and orders with `placed <= lastResetAt`. Agent integration (`apps/server/src/agent/service.ts` + Rule `1c` in `prompt.ts`) appends a compact soft taste hint only when `hasMemory` is true, bounded by a `2000ms` fail-open timeout so memory outages never block ordering. Profile UI (`apps/web/src/components/profile/preference-memory-section.tsx`) surfaces learned signals, safety precedence notice, and inline reset confirmation.
- Alternatives considered — Adding a `preference_memory_reset_at` column to `user_profiles` (deferred — requires a hosted migration and owner authorization; not strictly needed with append-only `idempotency_records`); storing preferences inside `agent_conversations.context` (rejected — lost when conversations are deleted or absent).
- Why this approach was selected — Zero migrations, zero RLS changes, durable across restarts and conversation deletion, immutable audit timestamp, preserves all historical order records and profile safety fields, and keeps hard constraints strictly authoritative.
- Why other approaches were rejected — Unapproved schema changes exceed Phase 9B execution boundaries; conversation-scoped memory breaks when users clear chat history.
- Advantages — Completely owner-isolated under existing RLS, zero PII or payment data stored, soft tie-breaker provably cannot admit excluded/non-veg/over-budget dishes, clean empty state after reset.
- Disadvantages — `idempotency_records` retains append-only reset markers for 10 years (minimal footprint; a dedicated column or retention cleanup job may be added in a future approved migration if desired).
- Trade-offs and security implications — Hard-constraint filters (`eligibility()`, budget, city) and MCP server remain sole enforcement authorities; soft preference hints are fenced as untrusted tie-breakers only.
- Affected files — `packages/shared/src/{preferences,index}.ts`, `packages/commerce/src/{preferences/index,index}.ts`, `apps/server/src/{preferences,app,agent/prompt,agent/service}.ts`, `apps/web/src/components/profile/preference-memory-section.tsx`, `apps/web/src/app/(account)/profile/page.tsx`, `tests/preference-memory.test.ts`, `tests/e2e/chat-phase8b.spec.ts`
- Verification method — `npm.cmd run verify` (`tests/preference-memory.test.ts`) and `npm.cmd run test:e2e` (Gate 6).
- Related decisions — DEC-028, DEC-046, DEC-103, DEC-107

## DEC-109 · Remove manual lat/lng inputs on onboarding, add `TRUST_PROXY` and Next.js security headers

- Decision ID — DEC-109
- Date — 2026-12-26
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — 10
- Status — Accepted
- Problem — Profile onboarding (reached immediately after `/signup`) forced customers to manually type raw decimal Latitude/Longitude coordinates; Express lacked configurable `trust proxy` for hosted TLS-terminating reverse proxies; Next.js lacked baseline response security headers.
- Context — `@twiggy/shared` already exports deterministic `cityCentres` for all 6 catalogue cities, and backend `profileSchema` still expects valid `lat`/`lng`.
- Selected approach — Remove raw visible `Latitude`/`Longitude` inputs from `apps/web/src/app/(account)/profile/page.tsx`; reuse `cityCentres` via `apps/web/src/lib/location-picker.ts` to auto-populate hidden `lat`/`lng` on city selection; add an optional `"Use my current location"` button (`navigator.geolocation`) with `"Using exact location"` pill, `"Use city center"` reset, and graceful inline fallback so onboarding is never blocked. Add optional `TRUST_PROXY` (`"true"`, `"false"`, or integer `1..10`, default `false`) to `apps/server/src/config/env.ts` and `app.set("trust proxy", config.TRUST_PROXY)` in `apps/server/src/app.ts`. Add `poweredByHeader: false` and baseline security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`) to `apps/web/next.config.ts`. Document full production deployment and rollback in `docs/DEPLOYMENT.md`.
- Alternatives considered — Making `lat`/`lng` optional on backend `profileSchema` (rejected — requires backend/serviceability changes when `cityCentres` already provides valid coordinates); hardcoding `app.set("trust proxy", 1)` unconditionally (rejected — safer as an explicit env var defaulting to `false` locally).
- Why this approach was selected — Zero backend schema/migration changes, improved customer onboarding UX, reliable rate-limiting and `Secure` cookies behind hosted reverse proxies, and stronger frontend security headers.
- Why other approaches were rejected — Unconditional `trust proxy` risks spoofed `X-Forwarded-For` on direct non-proxied deployments.
- Advantages — Customers never type raw GPS coordinates, zero regressions to existing 50 km serviceability guards, production-ready deployment checklist.
- Disadvantages — City-center coordinates are approximate until a user opts into `"Use my current location"`.
- Trade-offs and security implications — `Permissions-Policy` permits `geolocation=(self)` strictly for the optional user-triggered button while disabling camera/microphone.
- Affected files — `apps/web/src/lib/location-picker.ts`, `apps/web/src/app/(account)/profile/page.tsx`, `apps/web/next.config.ts`, `apps/server/src/config/env.ts`, `apps/server/src/app.ts`, `.env.example`, `docs/DEPLOYMENT.md`, `tests/{foundation,web-phase8a}.test.ts`
- Verification method — `npm.cmd run verify` and `npm.cmd run test:e2e`.
- Related decisions — DEC-028, DEC-089, DEC-108

## DEC-110 · Unified `discovery` search matching, aggregate zero-result `filterDiagnostics` and atomic profile city/location invariant

- Decision ID — DEC-110
- Date — 2026-12-26
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — Post-Phase 10 invariant hardening
- Status — Accepted
- Problem — (1) `search(profile, "discovery", { q })` silently dropped restaurants when `q` did not match restaurant name or ID before inspecting restaurant cuisines or dish names (e.g., searching `"brownie"` in Pune missed `Chaat Point 23` / `Chocolate Brownie`), and empty results gave no indication whether matching dishes existed in the city under blocked diet/allergen/budget constraints. (2) Updating `city` on an existing profile only auto-synced `address` for `evaluation` accounts, risking `profile.city !== address.city` or out-of-radius coordinates on registered profiles using simulated city-center defaults, and serviceability was checked only outside the transaction lock.
- Context — `resource === "restaurants"` / `"restaurant"` must remain strictly restaurant-scoped and `resource === "cuisines"` strictly cuisine-scoped. The agent already reads fresh persisted profile state via `context.loadProfile()` → `store.profile(user)` on every MCP tool call. Aggregate diagnostics must never leak restricted dish names, IDs, prices, or descriptions.
- Selected approach — (1) In `packages/commerce/src/index.ts`, widen `resource === "discovery"` free-text `q` (trimmed, case-insensitive; uppercased for IDs) to match across `r.name`, `r.cuisine`, `r.id`, `d.name`, and `d.id`, ranking relevance across both restaurant and matching dish names; keep `restaurants`/`restaurant` scoped to `r.name`/`r.id` and `cuisines` to `r.cuisine`. When `discovery` returns `0` restaurants, execute one owner-scoped, city-locked diagnostic read computing aggregate-only `filterDiagnostics: { existedInCity, filteredDishCount, blockedBy }` (`packages/shared/src/commerce.ts`). Surface `filterDiagnostics` in `search_restaurants` MCP text (`apps/server/src/mcp/tools.ts`) and instruct Genie (`apps/server/src/agent/prompt.ts` Rule `3`) never to claim an item does not exist when `existedInCity` is `true`. (2) In `apps/server/src/auth/store.ts` inside `pg_advisory_xact_lock`, enforce `isServiceableCityLocation(city, delivery, readServiceRadiusKm())` returning `"unserviceable"` (`422 DELIVERY_LOCATION_UNSERVICEABLE` in `routes.ts`), keep rejecting mismatched non-simulated addresses with `"city"`, and atomically sync `address` to `location(fields.city)` whenever `fields.city` changes for `evaluation`, missing address, or `address.simulated === true`.
- Alternatives considered — Merging `dishName` into `restaurants`/`restaurant` (rejected — blurs resource contracts); returning blocked dish names inside zero-result diagnostics (rejected — leaks restricted/allergen-conflicting catalogue items); client-only city/coordinate sync (rejected — server must own the invariant atomically under advisory lock).
- Why this approach was selected — Eliminates silent-drop discovery bugs and false "does not exist" answers without weakening RLS, diet/allergen/budget filtering, or resource boundaries; guarantees `profile.city === address.city` and serviceability inside the DB transaction.
- Why other approaches were rejected — Client-only checks or leaking restricted dishes would violate security and contract invariants.
- Advantages — Dish/cuisine/restaurant/ID discovery works uniformly; users get honest constraint explanations on zero results; city switches on simulated/evaluation profiles succeed seamlessly with zero mismatch errors.
- Disadvantages — Zero-result `discovery` queries run one additional owner-scoped city read to compute aggregate counts.
- Trade-offs and security implications — Diagnostic pass runs inside the same `twiggy.owner` RLS city boundary and outputs counts by reason code only (no dish identifiers or restricted fields).
- Affected files — `packages/shared/src/commerce.ts`, `packages/commerce/src/index.ts`, `apps/server/src/mcp/tools.ts`, `apps/server/src/auth/{store,routes}.ts`, `apps/server/src/{cart,commerce}.ts`, `apps/server/src/agent/prompt.ts`, `tests/invariants.test.ts`
- Verification method — All 5 workspace builds, `npm.cmd run docs:check`, `npm.cmd run lint`, `npm.cmd run format:check`, and `npm.cmd test` (incl. `tests/invariants.test.ts`).
- Related decisions — DEC-028, DEC-036, DEC-089, DEC-109

## DEC-111 · Explicit `city` omission contract, actionable `LOCATION_UNAVAILABLE` guidance and fresh per-turn `profile.city` context

- Decision ID — DEC-111
- Date — 2026-12-26
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — Post-Phase 10 invariant hardening
- Status — Accepted
- Problem — On a fresh `/chat` turn for a `Pune` user asking `"Brownie ya cake jaisa kuch hai?"` with no city mentioned, `search_restaurants` failed with `LOCATION_UNAVAILABLE` and Gemini asked which city the user was in. Investigation found three compounding causes: (1) `apps/server/src/agent/service.ts` never loaded or injected the user's saved `profile.city` into the model context (only MCP tools read it via `context.loadProfile()`); (2) `apps/server/src/mcp/schemas.ts:51` described optional `city` as `"Must match your delivery city."` while `prompt.ts` Rule `3` said `"call search_restaurants/get_menu directly using the profile city"`, causing the model to guess a city and trigger a mismatch at `packages/commerce/src/index.ts:137` (`q.city && city !== q.city`); (3) `apps/server/src/mcp/results.ts:37` collapsed `LOCATION_UNAVAILABLE` into the vague `"Check your delivery city."`. *(Note: `schemas.ts:171` `city: true` belongs to `menuOutput`'s `dishSchema.omit(...)`, not `searchInput`; `searchInput` already marks `city` optional via `.partial()`.)*
- Context — Cross-city requests explicitly named by the user (e.g., `"biryani in Mumbai"` on a `Pune` profile) must still validate and reject with `LOCATION_UNAVAILABLE`. Diagnostic logs must remain strictly non-PII.
- Selected approach — (1) Retain optional `city` on `searchInput` (`apps/server/src/mcp/schemas.ts`) with explicit omission guidance (`"Optional. Omit this field unless the user explicitly names a city in their message..."`), align `searchInput.shape.q` with `DEC-110`, and update `search_restaurants` description in `apps/server/src/mcp/tools.ts`. (2) Add optional `loadProfile` dependency on `createAgentService` (`apps/server/src/agent/service.ts`), wired in `apps/server/src/app.ts` to `(services?.repo ?? store).profile(user)`, injecting only the fresh non-sensitive `city` summary per turn with a `2000ms` fail-open timeout (zero stale cache across turns). (3) Tighten Rule `3` in `apps/server/src/agent/prompt.ts` to explicitly **omit** `city` unless named and retry immediately with `city` omitted if a guessed city triggers `LOCATION_UNAVAILABLE`. (4) Replace `"Check your delivery city."` in `apps/server/src/mcp/results.ts` with actionable mismatch guidance pointing to omitting `city` or updating `/profile`. (5) Emit a non-PII structured warning (`{ event: "mcp_tool_error", toolName: "search_restaurants", errorCode, hasExplicitCityArg }`) when `search_restaurants` fails with `LOCATION_UNAVAILABLE`.
- Alternatives considered — Removing `city` entirely from `searchInput` (rejected — explicit cross-city requests like `"biryani in Mumbai"` must remain detectable and rejected rather than silently returning Pune results); injecting full profile address/coordinates into the prompt (rejected — unnecessary PII and token bloat).
- Why this approach was selected — Eliminates model city guessing at all three layers (schema contract, fresh per-turn context, and system prompt) while preserving strict cross-city rejection and actionable observability.
- Why other approaches were rejected — Silently dropping explicit `city` args would confuse users asking for a different city; logging address/coordinates would violate PII hygiene.
- Advantages — Users never get asked for an already-saved city or hit false `LOCATION_UNAVAILABLE` errors when omitting city; real cross-city mismatches return clear instructions and emit non-PII Render diagnostics.
- Disadvantages — Adds one lightweight fail-open `loadProfile` lookup per chat turn in `apps/server/src/agent/service.ts` (capped at `2000ms`).
- Trade-offs and security implications — Only `profile.city` (or `"city not set"`) is injected into turn context; address text, coordinates, email, and user IDs are never exposed to Gemini or error logs.
- Affected files — `apps/server/src/mcp/{schemas,results,tools}.ts`, `apps/server/src/agent/{prompt,service}.ts`, `apps/server/src/app.ts`, `tests/invariants.test.ts`
- Verification method — All 5 workspace builds, `typecheck`, `lint`, `format:check`, `docs:check`, and `npm.cmd test` (incl. `tests/invariants.test.ts`).
- Related decisions — DEC-028, DEC-036, DEC-110

## DEC-112 · Fail-fast Gemini retries (`maxRetries: 0`), `AI_RATE_LIMITED`, stream error propagation, SSE heartbeats & scoped `LOCATION_UNAVAILABLE`

- Decision ID — DEC-112
- Date — 2026-12-27
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — Post-Phase 10 observability & stream resilience hardening
- Status — Accepted
- Problem — Live browser verification on `https://twiggy-genie-chi-teal.vercel.app` (Steps 2 & 6) observed repeated ~60s `POST /api/agent/chat/stream` timeouts with no tool trace and a stuck `PROCESSING…` badge. Root audit found: (1) `streamText`/`generateText` used AI SDK's default `maxRetries: 2` backoff inside a shared 60s `AbortController`, silently turning Gemini `429`/`5xx` retries into `AGENT_TIMEOUT`; (2) `for await (const part of result.fullStream)` dropped `part.type === "error"`; (3) `catch` in `service.ts` did not log sanitized provider status/code/message diagnostics or classify `429`/`RESOURCE_EXHAUSTED` as retryable `AI_RATE_LIMITED`; (4) `loadProfile` fail-open timeout emitted no warning; (5) `POST /api/agent/chat/stream` emitted zero SSE keepalive heartbeats while waiting on MCP/Gemini; (6) `chat-workspace.tsx` did not clear `activeTool` on `error` or premature stream close; and (7) `ab1eabe`'s `LOCATION_UNAVAILABLE` city-mismatch text also applied to `CartError` location failures.
- Context — Do **not** blindly increase `AGENT_TIMEOUT_MS`. Interactive chat turns must fail honestly and cleanly without silent mutation retries or PII leaks in logs.
- Selected approach — (1) Pass `maxRetries: 0` to `streamText`/`generateText` in `defaultModelRunner` (`apps/server/src/agent/service.ts`) so provider `429`/`5xx` errors surface immediately inside the 60s deadline rather than burning the budget on hidden backoff. (2) Extract `consumeModelFullStream()` to rethrow `part.type === "error"` instead of swallowing it. (3) Add `classifyProviderError()` + `sanitizeErrorSnippet()` to log sanitized non-PII `errorName`, `httpStatus`, `providerCode`, and redacted/truncated `errorMessage` (≤ 180 chars) via `logTurnMetrics`, mapping confirmed `429`/`RESOURCE_EXHAUSTED` to `AgentServiceError(429, "AI_RATE_LIMITED")`. (4) Emit non-PII `{ event: "agent_profile_load_timeout", timeoutMs: 2000 }` when the `loadProfile` fail-open timer fires. (5) Emit `: keepalive\n\n` every `12000ms` (with `.unref?.()` and cleanup in `finally`) on `POST /api/agent/chat/stream` (`apps/server/src/agent/routes.ts`); verified `consumeSseBuffer()` ignores comment frames cleanly (`invalidFrames === 0`). (6) Clear `activeTool` on `error` in both `reduceAgentStreamEvent()` (`apps/web/src/lib/agent-stream.ts`) and `chat-workspace.tsx` (`error`, premature close, and `finally` if still `running`). (7) Scope `"Omit city to search the saved delivery city..."` strictly to `SearchError` (`code === "LOCATION_UNAVAILABLE"`) in `apps/server/src/mcp/results.ts`, keeping `"Delivery location is unavailable for this request. Check your saved delivery address."` for `CartError`.
- Alternatives considered — Bumping `AGENT_TIMEOUT_MS` to 120s (rejected — hides `429`/provider failures instead of fixing them); `maxRetries: 1` (rejected for interactive 60s budget — a single provider backoff stall plus MCP round trips can still starve the turn when the user is better served by immediate `AI_RATE_LIMITED` feedback).
- Why this approach was selected — Turns opaque 60s hangs into observable, sanitized, retryable errors while keeping idle proxy connections alive and preventing stuck UI spinners.
- Why other approaches were rejected — Silent backoff and swallowed stream errors mask rate limits and delay user feedback.
- Advantages — Immediate `429`/`AI_RATE_LIMITED` classification, full non-PII error observability in Render logs, proxy-safe 12s SSE heartbeats, accurate `CartError` vs `SearchError` wording, zero stuck `PROCESSING…` badges.
- Disadvantages — Transient single-blip Gemini `5xx` errors surface immediately to the user for manual retry instead of retrying transparently.
- Trade-offs and security implications — `sanitizeErrorSnippet()` strips API keys (`AIza...`, `key=...`), bearer tokens, `tg_eval_`/`tg_del_` prefixes, and emails before logging; raw response bodies and prompts are never logged.
- Affected files — `apps/server/src/agent/{service,routes}.ts`, `apps/server/src/mcp/results.ts`, `apps/web/src/lib/agent-stream.ts`, `apps/web/src/components/chat/chat-workspace.tsx`, `tests/{invariants,web-phase8a}.test.ts`, `README.md`
- Verification method — `docs:check`, `typecheck`, `lint`, `format:check`, `npm.cmd test`, and all 5 workspace builds.
- Related decisions — DEC-094, DEC-102, DEC-111

## DEC-113 · Include `confirmationId` in `preview_order` `content[0].text` for external MCP interoperability

- Decision ID — DEC-113
- Date — 2026-12-27
- Agent — Google Antigravity (Model: Gemini Helium, Reasoning effort: High)
- Development phase — Post-Phase 10 MCP interoperability fix
- Status — Accepted
- Problem — External MCP clients such as Claude.ai surface only `content[0].text` to the model and drop `structuredContent`, preventing the model from chaining `preview_order` → `place_order` because `confirmationId` existed solely in `structuredContent`.
- Context — Zero schema, migration, RLS, or security-policy changes are permitted. The built-in web agent (`apps/server/src/agent/service.ts`) already reads `structuredContent` exclusively (replacing `confirmationId` with `[HELD_SERVER_SIDE]` via `sanitizeToolOutputForModel()`), hashes it into `ConfirmationVault`, and never copies raw MCP `content[0].text` into logs, `logTurnMetrics`, SSE `tool_completed` summaries, or user-facing chat replies.
- Selected approach — Keep `structuredContent` (`previewOutput.parse(...)`) completely unchanged, and append one explicit line to `preview_order`'s `content[0].text`: `confirmationId: ${confirmationId} (use only when calling place_order after explicit user consent; never repeat in user-facing text or logs)`. Update prose descriptions on `preview_order` (`apps/server/src/mcp/checkout.ts`) and `placeInput.confirmationId` (`apps/server/src/mcp/schemas.ts`) to clarify valid tool-chaining while forbidding repetition in user-facing replies or logs. Also include already-sanitized `restaurant.name` / dish `name` alongside IDs in `preview_order` and `search_restaurants` text summaries.
- Alternatives considered — Making `confirmationId` optional on `place_order` (rejected — weakens deterministic preview binding); changing `outputSchema` (rejected — breaks MCP contract).
- Why this approach was selected — Restores Claude.ai and text-only MCP client interoperability with zero schema/DB changes while preserving ownership checks, cart-version checks, preview expiry, `idempotencyKey`, and `HIGH_VALUE_APPROVAL_REQUIRED` (> INR 2,000) intact.
- Why other approaches were rejected — Dropping `confirmationId` would weaken checkout safety.
- Advantages — Full end-to-end `preview_order` → `place_order` interoperability in Claude.ai and other text-only MCP clients; human-readable names alongside IDs in MCP text output.
- Disadvantages — External MCP clients that expose raw tool text to end users rely on the appended instruction and client policy not to repeat `confirmationId` verbatim.
- Trade-offs and security implications — Built-in web agent never exposes `confirmationId` in model context, logs, SSE events, DB context, or user replies (`tests/agent-phase7bc.test.ts` + `tests/invariants.test.ts`). `scripts/verify-mcp-checkout.mjs:48` still retains the legacy `!r.content.includes(p.confirmationId)` check (noted for future update).
- Affected files — `apps/server/src/mcp/{checkout,schemas,tools}.ts`, `tests/{mcp-checkout,invariants}.test.ts`, `docs/{DECISION,CHANGELOG,HANDOFF,TESTING}.md`
- Verification method — `docs:check`, `typecheck`, `lint`, `format:check`, `npm.cmd test`, and `@twiggy/server` / workspace builds.
- Related decisions — DEC-078, DEC-094, DEC-112
