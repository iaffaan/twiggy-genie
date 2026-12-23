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
