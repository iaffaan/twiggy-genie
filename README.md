# twiggy-genie
AI-powered food ordering platform with MCP integration, conversational commerce and intelligent safety guardrails

## India AI Open · Round 2

Phase 0 covers the engineering plan and a reproducible audit of the supplied food catalog. Phase 1 adds a development page and a health API. Database, MCP, ordering, authentication and AI remain future work.

## Local workspace

Use Node 22.23.2 and npm 12.2.1 as tested. In Windows PowerShell use the commands below. Other shells can use npm. No global TypeScript, Docker, data files or credentials are needed for these commands.

```powershell
npm.cmd ci
npm.cmd run verify
npm.cmd run dev
```

Open http://localhost:3000 and check http://localhost:4000/health. Stop with Ctrl+C. Run `npm.cmd run dev:web` and `npm.cmd run dev:server` in separate terminals for independent restarts. Rebuild shared code after contract edits with `npm.cmd run build -w @twiggy/shared` and restart consumers. Stop dev before `npm.cmd run build` then `npm.cmd start`.

Use `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run docs:check`, `npm.cmd test` and `npm.cmd run test:watch` individually. `npm.cmd run format` writes project code and configs only. The [verification guide](docs/TESTING.md) covers scope.

The root [.env.example](.env.example) is a reference. Put optional PORT and WEB_ORIGIN overrides in apps/server/.env and NEXT_PUBLIC_API_URL in apps/web/.env.local. WEB_ORIGIN must be a canonical HTTP(S) origin without a trailing slash. Rebuild web after changing its public API origin. Keep PORT local to the API so Next retains port 3000. NODE_ENV defaults to development on the API. Set it to production in the API environment for production use. Future secret names are placeholders only.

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

## Evaluation results

No ordering evaluations have run. Success, violations, calls, latency and cost remain unmeasured. Publish measured results here using the [evaluation plan](docs/EVALUATION.md) before submission.
