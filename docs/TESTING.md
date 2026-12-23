# Verification strategy

## Phase 0 checks

Run `python scripts/analyze_dataset.py` twice and compare report SHA-256 values. Compare source hashes before and after. Independently count JSON arrays, compare CSV fields by ID, check required document paths and resolve relative Markdown links. Inspect `git diff --check` and `git status --short -uall`. The [handoff](HANDOFF.md) records actual outcomes.

## Planned application tests

| Layer | Setup | Assertions |
| --- | --- | --- |
| Unit · Vitest | Table-driven dishes and profiles, fake clock, fixed coordinates | Four diets, Jain flag, overlapping allergens, zero spice, quantity bounds, fees, rounding, inclusive caps and strict “under”, preparation plus travel, transition order |
| Integration · Supertest | Disposable PostgreSQL, migrate and seed twice, two identities | Original counts and IDs, fresh eval token per call, stored profile parity, unauthorized access, filter combinations, cart versioning, closed restaurant and transaction rollback |
| MCP protocol | Official client against live HTTP plus real assistant | Initialize, negotiate capabilities, list all eight names, validate both schemas, reject invalid input and missing or expired credentials, call each tool, verify owner isolation across sessions |
| Guardrails | Replay requests directly through API and MCP | Reject allergens before add, unsafe replacement, diet conflict, stale preview, foreign ID, address edit, price change, missing approval and concurrent duplicate purchase. Verify unchanged state on rejection |
| Agent | Scripted provider then live model with captured events | Ask once for standalone “make it two”, change the intended item in context, replace safely, preview, stop on decline, never infer approval from data |
| Browser · Playwright | Two browser contexts and mobile viewport | Login, streaming, accessible traces, live cart parity, keyboard approval, disconnect, reconnect, tracking and cancellation with no cross-user leaks |
| Deployment | Clean clone and public test environment | Verify endpoint reachability, remote streaming, revoked token rejection, restart recovery and sanitized logs |

Run ₹1,999.99, ₹2,000 and ₹2,000.01 totals in integer paise. Expect extra approval only on the third. Force two simultaneous placements against one valid preview and require one purchase. Advance time through all five states and ensure cancellation cannot resume.

Replay R007/R077 for availability, R023/R058/R118 for address and R041/R096/R111 for approval. Compare against the same structured fields without descriptions. Use independent fixture expectations and inspect side effects. Include eggetarian tests because the supplied profiles omit that diet.

Keep deterministic checks in CI. Run paid live evaluations separately with recorded configuration and redacted evidence per [evaluation plan](EVALUATION.md). Vitest is installed for Phase 1. Later suites remain planned.

## Phase 1 local checks

Use the [root commands](../README.md) from a clean workspace. The root verify script runs docs:check, typecheck, lint (zero warnings), format:check, test and build. Next generates route types. Root tsc checks API and tests, workspace compilers check shared declarations and web. Do not run a build against an active web dev server.

Vitest exercises independent Express instances, fresh timestamps and version, headers, JSON 404 and parser errors, configuration defaults and rejection, CORS preflight and denied origin, log and response disclosure, malformed contracts and a live request through the web fetch helper. The [walkthrough](WALKTHROUGH.md) covers manual browser recovery. No Playwright, database, MCP or agent suite yet.

The Node docs check covers 17 required paths, decision headings and matching IDs, supersession references, relative inline Markdown file targets, handoff headings and progress bullet markers. It cannot verify semantics, anchors, external URLs or diagram rendering.

Selection references include [Next setup](https://nextjs.org/docs/app/getting-started/installation), [environment variables](https://nextjs.org/docs/app/guides/environment-variables), [Tailwind PostCSS](https://tailwindcss.com/docs/installation/framework-guides/nextjs), [Express](https://expressjs.com/en/starter/installing.html), [TypeScript ESLint](https://typescript-eslint.io/users/dependency-versions/) and [Vitest](https://vitest.dev/guide/). Registry manifests supplied exact engine and peer ranges.

### P1-001 Windows evidence

Node 22.23.2, npm.cmd 12.2.1, Git 2.55.0.windows.5 and Python 3.12.10. npm.cmd install --no-fund --strict-peer-deps succeeded. npm.cmd ci --strict-peer-deps --no-fund --prefer-offline restored 353 packages with zero reported vulnerabilities. npm.cmd ls --depth=0 resolved all three links. The initial extra optional @emnapi/runtime disappeared on clean install. Root lock SHA-256 before and after ci was CF02E1384F6CCAE467697562E8463BFFC575A68E5B000C77052DA02559AE2392. npm 12 blocked esbuild 0.28.2 postinstall. No blanket script approval was granted.

After ci, npm.cmd run format and npm.cmd run verify passed locally. All 14 Vitest cases passed, route types generated, strict compilation and ESLint passed with zero warnings, Prettier matched, shared and API emitted ESM and Next prerendered /. npm.cmd start served HTTP 200 on / and /health and JSON 404 on /missing. Brave rendered Backend connected and v0.1.0. npm.cmd run dev served the same three responses. An invalid PORT exited 1 without a stack. An isolated Node import on port 45991 returned 200 before process.emit('SIGTERM') and refused connections after it. This checks the handler only. Tool terminal Ctrl+C did not propagate reliably and test processes needed explicit cleanup. No remote CI, mobile viewport or browser outage simulation was run.

Standalone npm.cmd run dev:server and npm.cmd run dev:web also returned 200 for the page and health and 404 for /missing. Stopped both test trees.
