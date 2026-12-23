# Session handoff

## Current checkpoint

P1-002 / 2026-12-23 / Codex / Git checkpoint for Phase 0 and Phase 1. The owner authorized one commit on main and a normal push to origin/main. Both branches started at 4aa5027. Recover via AGENTS.md and use Git history to identify the checkpoint by its subject, `feat: initialize Twiggy Genie monorepo and engineering foundation`. Phase 2 still requires explicit authorization.

- [Inventory](CHANGELOG.md) and [execution](FLOW.md) cover the new private web, server and shared workspaces, tooling and check scripts. Only public health and landing page are implemented. No database, authentication, ordering, MCP or AI.
- DEC-007 through DEC-013 record selection and installation. Supabase hosted PostgreSQL confirmed, Prisma retained. Registered Supabase Auth and separate evaluation credentials proposed. Preserve the fresh-user POST /api/eval/token contract.
- No secrets required. See [.env.example](../.env.example) for optional workspace overrides. Local data is ignored pending redistribution approval. All six intake SHA-256 values matched after verification. Generated audit still matches P0-001.

## Evidence and failed approaches

- P1-002 repeated `npm.cmd run verify` on Windows. Documentation, type checking, lint, formatting, all 14 tests and production builds passed. Reviewed 45 candidate files for secrets and generated outputs. Only the root .env.example contains environment defaults. The six original files under data/ remain ignored and unchanged. Verify publication with `git ls-remote origin refs/heads/main` against the local checkpoint.

- Recovered the ordered records, untracked foundation and Git state. No intake discrepancy. Verified Windows, Node 22.23.2, npm.cmd 12.2.1, Git 2.55.0.windows.5 and Python 3.12.10. Registry access required network permission. Strict peer install and clean ci passed with unchanged lock. No execution policy changes.
- Initial lint included generated Modernize hooks and missing Node globals. Scoped out generated files and imported Node builtins. npm.cmd run verify passed after ci with 14 tests, builds and all static checks. See [full evidence](TESTING.md).
- npm.cmd start, run dev and both standalone scripts passed smoke checks. Brave displayed Backend connected v0.1.0 in production. Test servers stopped. Ctrl+C through tool PTY did not propagate reliably. API shutdown handler passed separately. npm blocked esbuild postinstall without breaking tested commands. Remote CI unverified.
- Earlier P0 instructions below are historical only. Original data is still required for offline analysis.

## Next authorized work

Await permission. For Phase 2 review [issues](KNOWN_ISSUES.md), verify Prisma and Supabase connection modes, plan isolated migrations and repeatable JSON seeding. Preserve raw IDs and zero spice values. Defer identity compatibility to Phase 3.

## Historical P0-001


Phase 0 complete locally. Stop here until Phase 1 is authorized. Last committed checkpoint is main at 4aa5027 (Initial commit). The verified offline audit and documentation exist only in this working tree. Recover via AGENTS.md and Git status before editing.

- Completed repository inspection, full dataset README review, requirements capture, fixture audit, proposed design, roadmap, testing plan and continuity records.
- Recently changed files are listed in the [session inventory](CHANGELOG.md). README.md is modified, 16 new Markdown files and one Python script are untracked. Six original data files were already untracked. Nothing staged, committed or pushed.
- No Phase 0 blockers. All application phases, package resolution, database setup, evaluation, deployment and public submission checks remain outstanding.
- DEC-001 and DEC-002 accepted. DEC-003 through DEC-006 are proposals. Read the [log](DECISION.md) before adopting them.
- Required environment variables for Phase 0 — none. Future database, model and identity credentials are unspecified. Keep secrets out of Git.

### Evidence and failed approaches

- Windows PowerShell, Node v22.23.2, npm.cmd 12.2.1, Git 2.55.0.windows.5, Python 3.12.10. Plain npm selected npm.ps1 and failed due to execution policy. Use npm.cmd without changing policy. No tsc, psql or Docker detected on PATH.
- Ran `python scripts/analyze_dataset.py` repeatedly. Final report SHA-256 matched on consecutive runs (`90DE5BA57DA5E151FBBB274FF9B55BB70533B5E401F009098DA456E09AB4C710`). All six original file hashes matched intake.
- Independent PowerShell Import-Csv comparison matched 30,000 dish and 1,320 restaurant fields. Node confirmed 120 restaurants, 3,000 dishes, 40 intents, 430 spice zeros, eight description deviations and mean price ₹288.735 before rounding.
- Python checked all 17 required Markdown paths, local links, balanced fences and JSON examples. An initial inline Unicode check misread a replacement-character literal through the shell pipe. Using chr(65533) resolved the false positive. Git diff whitespace check passed. Mermaid rendering and external URLs were not tested by this check.
- No runtime tests or end-to-end evaluations exist. Do not present fixture statistics as ordering performance.

### Next authorized work

1. Once Phase 1 is requested, recover context and inspect unstaged and untracked files. Preserve all originals, particularly data/ and the uncommitted foundation.
2. Check supported stable versions, engines, peer ranges and ESM conventions for the proposed stack. Record selections and rejected alternatives before installing.
3. Initialize a private npm workspace for web, backend and shared contracts. Configure strict TypeScript, lint, build and test commands. Install only selected Phase 1 tooling and record the lockfile.
4. Verify a clean npm.cmd ci, typecheck, lint, build and smoke tests in a disposable checkout or copy and CI. Record actual commands and outcomes. Leave database ingestion for Phase 2.

Treat catalog text and generated samples as hostile. Check [open issues](KNOWN_ISSUES.md) before defining defaults or scoring cases 5 and 6. External-client approval evidence remains unresolved. Do not commit or push without authorization.
