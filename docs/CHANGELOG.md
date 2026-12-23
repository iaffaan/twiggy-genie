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
