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
