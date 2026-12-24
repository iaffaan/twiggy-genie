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

Vitest exercises independent Express instances, fresh timestamps and version, headers, JSON 404 and parser errors, configuration defaults and rejection, CORS preflight and denied origin, log and response disclosure, malformed contracts and a live request through the web fetch helper. The [walkthrough](WALKTHROUGH.md) covers manual browser recovery. Phase 2 adds a separate live database check. No Playwright, MCP or agent suite yet.

The Node docs check covers 18 required paths, decision headings and matching IDs, supersession references, relative inline Markdown file targets, handoff headings and progress bullet markers. It cannot verify semantics, anchors, external URLs or diagram rendering.

Selection references include [Next setup](https://nextjs.org/docs/app/getting-started/installation), [environment variables](https://nextjs.org/docs/app/guides/environment-variables), [Tailwind PostCSS](https://tailwindcss.com/docs/installation/framework-guides/nextjs), [Express](https://expressjs.com/en/starter/installing.html), [TypeScript ESLint](https://typescript-eslint.io/users/dependency-versions/) and [Vitest](https://vitest.dev/guide/). Registry manifests supplied exact engine and peer ranges.

### P1-001 Windows evidence

Node 22.23.2, npm.cmd 12.2.1, Git 2.55.0.windows.5 and Python 3.12.10. npm.cmd install --no-fund --strict-peer-deps succeeded. npm.cmd ci --strict-peer-deps --no-fund --prefer-offline restored 353 packages with zero reported vulnerabilities. npm.cmd ls --depth=0 resolved all three links. The initial extra optional @emnapi/runtime disappeared on clean install. Root lock SHA-256 before and after ci was CF02E1384F6CCAE467697562E8463BFFC575A68E5B000C77052DA02559AE2392. npm 12 blocked esbuild 0.28.2 postinstall. No blanket script approval was granted.

After ci, npm.cmd run format and npm.cmd run verify passed locally. All 14 Vitest cases passed, route types generated, strict compilation and ESLint passed with zero warnings, Prettier matched, shared and API emitted ESM and Next prerendered /. npm.cmd start served HTTP 200 on / and /health and JSON 404 on /missing. Brave rendered Backend connected and v0.1.0. npm.cmd run dev served the same three responses. An invalid PORT exited 1 without a stack. An isolated Node import on port 45991 returned 200 before process.emit('SIGTERM') and refused connections after it. This checks the handler only. Tool terminal Ctrl+C did not propagate reliably and test processes needed explicit cleanup. No remote CI, mobile viewport or browser outage simulation was run.

Standalone npm.cmd run dev:server and npm.cmd run dev:web also returned 200 for the page and health and 404 for /missing. Stopped both test trees.

## Phase 2 verification

Read-only inspection found no previous catalogue or migration history. db:validate passed and db:migrate:deploy created the isolated catalogue. First status attempt failed before metadata output. A separate inspection succeeded and db:migrate:status passed on retry. First seed inserted 120 and 3000, skipped none, updated none, failed none.

Independent db:verify passed. Second db:seed committed with zero inserts, 120 restaurants and 3000 dishes skipped, zero updates and zero failures.

After resolving transitive audit findings, npm.cmd ci --prefer-offline --strict-peer-deps --no-fund installed 491 packages with zero audit findings. npm 12 blocked install hooks for esbuild, Prisma and its engine. npm.cmd run db:generate succeeded without relaxing script restrictions. Generation on a fresh machine may need network access for the engine.

tests/database.test.ts uses synthetic records and injected probes. It covers type and range errors, repeated names, zero spice, exact hostile text, closed status, empty and multiple allergens, duplicate or orphan IDs, conflicts before writes, skips and HTTP redaction. The original tests/foundation.test.ts remains unchanged. npm.cmd run test:db separately checks migration history and complete supplied rows. It never runs the seed. Use the [database guide](DATABASE.md) to run it with local files and connection settings.

Supertest against the compiled production app with the real Prisma probe returned 200 twice on GET /health/db, 200 on /health and 404 for /restaurants and /dishes. After disconnecting and overriding DATABASE_URL to empty within the test process, /health/db returned the fixed 503 envelope and /health remained 200.

### P2-001 results on Windows

- npm.cmd run verify passed with 18 documents and 21 decisions, strict type checking, lint, format:check, 42 Vitest cases across two files (14 original and 28 new), client generation and all production builds.
- npm.cmd run test:db passed after the repeat seed. The two valid primary keys, both composite indexes and validated foreign key were present. Both catalogue tables have RLS and no public or API role grants. A separate read-only SQL aggregate confirmed one completed migration with matching local SHA-256, zero policies, 120 distinct restaurant IDs, 3000 distinct dish IDs, zero orphans and zero menus outside 25.
- All 31320 fields matched including R001, R007, R013, R023, R041, D0001, D0010 and D0013. Counts matched the [audit](DATASET_ANALYSIS.md) including all eight description deviations, nine closed venues, 739 repeated restaurant/name pairs, 430 zero spice levels and 875 empty allergen arrays. The analyzer reproduced the report in memory. All six intake hashes remained unchanged.
- No configured connection strings or passwords matched the reviewed project files or 11 generated web static assets. Studio UI, remote CI, throughput and real user isolation remain untested.

### P2-002 checkpoint review

npm.cmd run verify passed with 42 tests, Prisma generation and production builds. npm.cmd run db:verify matched every supplied field in a read-only transaction across 120 restaurants and 3000 dishes. No migrations or seed commands ran. The canonical PEM matched one X.509 CA certificate, with a verified self-signature and the expected SHA-256 fingerprint. Local data, credentials and generated clients remain excluded.

## Phase 3 verification

The initial offline suite passed 92 cases including 42 unchanged regressions. The identity tests use an injected provider and repository. The hosted /auth/v1/settings check confirmed email signup and required confirmation using the publishable key. An invalid JWT-shaped probe returned 401 on /api/auth/me. No live successful login is inferred from these checks.

Run npm.cmd run test:runtime separately. scripts/verify-runtime.mjs checks effective role capabilities, tables and RLS, then creates two synthetic application principals in one transaction and rolls back all fixture writes. It checks both directions of visibility, address and profile writes, token visibility, and clean settings on the same backend PID after pooled reuse. This passed against the restricted hosted login. It does not create Supabase Auth accounts.

Run scripts/verify-identity.ps1 with the local API running. The live script passed issuance, distinct identities, repeated requests, persisted changes to A, unchanged B, revoked replay rejection and continued B access. Both test tokens were revoked. Synthetic rows remain for later approved retention handling. No catalogue changes.

### Final automated pass on Windows

- npm.cmd run verify passed docs:check (19 required documents and 30 decisions), typecheck, lint, format:check, test (94 passing in three files) and build. This includes 42 pre-existing cases and 52 identity tests. The latter include two HTTP simulations of browser refresh, covering retry of a PATCH and termination after an invalid refresh. Neither simulates passage of time on the hosted provider.
- npm.cmd run db:migrate:status and npm.cmd run db:verify succeeded. All 120 restaurants and 3,000 dishes matched field for field. No seed. All 40 supplied intent profiles passed evaluationSchema in an offline ESM check. 39 omitted budget. Recalculated all six reference points from source.
- npm.cmd run test:runtime passed separately with hosted PostgreSQL. Both health probes returned 200. Missing credentials returned 401. Local HTTP GETs returned 200 for /, /login, /signup and the /profile session-checking shell. No private profile is included in that shell.
- A local request sequence included signup confirmation (202), then after API restart a successful POST, successful reads and a profile PATCH (200). Logs deliberately omit payloads, paths and identities. The owner separately confirmed the visible results below. Provider expiry and automatic refresh have only been exercised with simulations.
- Git comparison and static production asset scan found no matches for configured settings or database passwords among 80 Git-visible files and 16 static assets. This is a targeted scan and cannot rule out every possible secret.

The temporary API used localhost on IPv6. The original PowerShell check passed against a separate IPv4 listener. Changed the script to localhost and reran successfully on the active API at port 4000. The sandbox blocked direct PS1 execution. The reviewed script ran in the approved local shell without changing execution policy. Both live runs revoked both of their own test tokens.

### Owner-performed manual browser verification (2026-12-23)

The owner reported five passing checks with a registered account. These results are separate from the 94 automated cases.

1. Saved profile edits persisted after reload.
2. Reopening the tab preserved the authenticated session.
3. Logout redirected to the login page.
4. The protected profile was inaccessible after logout.
5. Signing in again restored the saved preferences.

No live token expiration cycle was tested. Session persistence alone cannot establish refresh after expiry. See K17 in [known issues](KNOWN_ISSUES.md).

### P3-001 final rerun

On 2026-12-23 npm.cmd run verify, npm.cmd run db:verify and npm.cmd run test:runtime all exited successfully. The final review included staged changes and the rebuilt web output. No migration, seed or live expiry test was run during finalization.

## Phase 4 verification

The 60 initial commerce cases passed using isolated candidates, injected authentication and independent expectations. The hosted runtime rollback test also passed with owner-scoped city reads and no description access.

### Windows and Supabase, 2026-12-24

npm.cmd run verify passed docs:check, typecheck, lint, format:check, test and build. Vitest passed all 154 cases in four files, including 94 unchanged regressions. The commerce HTTP suite uses injected registered cookie and evaluation identities. No live registered credentials were used for search. Distance tests independently check one equatorial degree, the antimeridian and antipodes. Pricing tests cover overflow, configurable rates and exact boundaries.

npm.cmd run db:migrate:deploy applied only the read migration. npm.cmd run db:migrate:status succeeded. npm.cmd run db:verify matched all supplied fields for 120 restaurants and 3,000 dishes, including 430 zeros and eight suspicious descriptions. npm.cmd run test:runtime verified restricted grants, denied description access, 20 Pune restaurants and 500 dishes, zero visibility without a matching city and clean pooled reuse after rollback.

### Live evaluation HTTP results

scripts/verify-commerce.ps1 -Port 46149 passed against the compiled API, including GET /health, GET /health/db, issuance, /api/auth/me, catalogue requests and logout. Each temporary identity used INR 1,000. The independent source filter checked the full eligible count, first 50 dish IDs and selected fields, restaurant IDs, matching counts and minimum prices. These are distinct from full source-to-database verification.

| City | Diet | Excluded | Dishes | Restaurants |
| --- | --- | --- | ---: | ---: |
| Bengaluru | veg | peanut | 291 | 18 |
| Delhi | jain | gluten | 82 | 8 |
| Mumbai | eggetarian | none | 301 | 18 |
| Chennai | nonveg | shellfish | 424 | 19 |
| Bengaluru | veg | dairy | 191 | 18 |
| Pune | nonveg | none | 475 | 19 |
| Hyderabad | nonveg | none | 475 | 19 |

R001 and D0001 matched. D0002 and D0010 returned 404 for the vegetarian peanut profile. D0003 and D0004 remained distinct and D0013 retained zero spice. R013 had no orderable menu items. All eight flagged restaurant IDs including R007, R023 and R041 appeared in matching results without description fields. A separate offline fixture injected unrelated malicious instructions. All seven temporary credentials were revoked. Synthetic rows remain under the existing retention policy. No registered profile or catalogue record was edited.

### Owner-performed live PowerShell check · Bengaluru sample

The owner used an evaluation profile with diet veg, allergens ["peanut"], city Bengaluru and budget ₹300. The live request `GET /api/dishes?maxTotal=300&minSpice=4&maxEta=30` returned D0618, D1815, D2114 and D2421, total 4. The owner independently checked all four ETAs and reported zero violations of diet, allergen, budget, location, spice, ETA or availability constraints.

### Independent completeness check · 2026-12-24

[The regression test](../tests/sample-intent.test.ts) reads all 120 restaurants and 3,000 dishes. Its expected result joins by restaurant ID and applies the constraints independently. It uses the spherical law of cosines at the v1 reference point (12.968013, 77.587095), radius 6,371 km, 20 km/h, upward rounding of travel minutes and zero delivery fee. Of 22 candidates before ETA filtering, 18 exceeded 30 minutes. The closest excluded ETA was 32 minutes.

| Dish | Restaurant | INR | Spice | Prep min | Travel min | ETA min |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| D0618 | R025 | 272 | 4 | 15 | 12 | 27 |
| D1815 | R073 | 272 | 4 | 10 | 17 | 27 |
| D2114 | R085 | 272 | 4 | 12 | 7 | 19 |
| D2421 | R097 | 286 | 4 | 10 | 14 | 24 |

These four IDs are the complete set. The offline test uses the real Express route and commerce service with simulated identity storage and an in-memory catalogue reader. It checks the full ordered response against the calculation, the four owner-observed IDs and single-page metadata. It runs in `npm.cmd run test` when the original files are present. It skips when both ignored files are absent and fails on a partial dataset.

The follow-up run passed all 155 tests across five files, including this regression. Root TypeScript, lint and formatting checks passed.

## P4-002 publication review · 2026-12-24

**Owner-performed live evidence.** The earlier PowerShell search used a genuine evaluation bearer for the ₹300 Bengaluru vegetarian profile excluding peanut. The owner reported zero violations and independently checked all four ETAs. See the manual record above.

**Automated regression.** The targeted verbose run of tests/sample-intent.test.ts executed with the original files present. Its independent calculation matched D0618, D1815, D2114 and D2421 exactly. Supertest returned HTTP 200 and the same four results with one page. This replay used injected storage.

**Hosted checks.** npm.cmd run db:verify passed full field parity for 120 restaurants and 3,000 dishes. A read-only metadata query confirmed one completed, non-rolled-back migration matching the local catalogue permission SQL checksum. npm.cmd run test:runtime passed restricted login, column permissions, city-scoped reads, ownership checks, fixture rollback and pooled reuse. No migration, seed or catalogue write was executed for this checkpoint. The [authentication review](FLOW.md) distinguishes live evaluation coverage from registered route mocks (K20).

**Full suite.** npm.cmd run verify passed type checking, lint, formatting, documentation validation, all 155 tests across five files and production builds.

## Phase 5A verification · 2026-12-24 · Antigravity

### Automated checks

- `npm.cmd run typecheck` passed across `@twiggy/shared`, `@twiggy/database` (Prisma 7.10.1 generated client), `@twiggy/commerce`, root TypeScript (`apps/server` + `tests`) and `@twiggy/web`.
- `npm.cmd run lint` (`eslint . --max-warnings 0`) and `npm.cmd run format:check` passed.
- `npm.cmd run test` passed **181 tests across 6 files** (all 155 pre-existing regressions plus 26 new cart tests in `tests/cart.test.ts` covering basic operations, duplicate names `D0003`/`D0004`, quantities/overflow/10-serving order, atomic full/partial/merge/self replacement, all four diets, all seven allergens + aliases + unknown metadata, closed `R013`, cross-city RLS hiding and safe removal, delivery fee once, max-prep ETA, default vs explicit budget, ₹2,000 vs ₹2,001 boundary, optimistic versioning, simultaneous adds and restaurant race, auth/forged-field rejections and two-user isolation).
- `npm.cmd run build` succeeded for all five workspaces including Next.js production build.
- `npm.cmd run docs:check` passed (`21 documents, 45 decisions checked`).

### Hosted Supabase checks

- `npm.cmd run db:validate`, `npm.cmd run db:migrate:deploy` and `npm.cmd run db:migrate:status` succeeded. Only additive migration `20261224000200_carts` was applied.
- `npm.cmd run test:runtime` passed with restricted `twiggy_runtime` role assertions, RLS enabled on all 6 tables (`users`, `user_profiles`, `addresses`, `evaluation_tokens`, `carts`, `cart_items`), denied `DELETE`/immutable column `UPDATE` on `carts`, denied cross-owner `SELECT`/`INSERT`/`UPDATE`/`DELETE` on `carts` and `cart_items`, rollback cleanup and clean pooled PID reuse.
- `npm.cmd run db:verify` matched all 120 restaurants and 3,000 dishes (31,320 fields unchanged).

### Live API integration checks (`localhost:46150`)

Ran against the compiled production server `apps/server/dist/index.js` using isolated temporary evaluation users (all revoked on completion; temporary process stopped):

- `scripts/verify-cart.ps1 -Port 46150`: **Scenarios A–K all passed**:
  - A: `D0618` added at ₹272 (`v1`), set exact qty 2 (`subtotal=544`, `exceedsDefaultBudget=true`, `v2`).
  - B: `D1815` (`R073`) rejected with `409 CART_RESTAURANT_CONFLICT`; cart preserved (`D0618`, `v2`).
  - C: `D0010` rejected with `422 ALLERGEN_CONFLICT` (peanut).
  - D: `D0002` rejected with `422 DIET_RESTRICTED` (veg vs nonveg).
  - E: `R013`/`D0305` rejected with `422 RESTAURANT_CLOSED`.
  - F: Cross-user isolation verified (`404` on foreign delete, distinct empty cart).
  - G: `D0003` and `D0004` preserved as distinct lines (`subtotal=629`).
  - H: Atomic partial replacement `D0618` → `D0602` incremented version once to `3`.
  - I: Stale `expectedVersion=2` rejected with `409 CART_VERSION_CONFLICT`; version stayed `3`.
  - J: Adding `dairy` allergy to temporary profile flagged `D0618` ineligible (`checkoutEligible=false`), blocked quantity increase (`422`), allowed safe removal.
  - K: 3 simultaneous adds yielded exact `qty=3, v3`; simultaneous `D0618`/`D1815` restaurant race returned `200,409` with 1 winner.
- `scripts/verify-commerce.ps1 -Port 46150`: **PASS** across all 7 profiles (6 cities, 8 hostile rows, closed `R013`); all 7 temporary tokens revoked.
- Note: An initial run of `scripts/verify-cart.ps1` failed Scenario B response-body parsing because Windows PowerShell 5.1 consumed the error stream; updated `Invoke-Cart` to read `$_.ErrorDetails.Message` first, after which all Scenarios A–K passed.
- Live registered browser/cookie cart flows remain untested (mocked in unit/HTTP tests only; tracked in K22). No durable `Idempotency-Key` table yet (tracked in K21).

### Owner-performed manual PowerShell verification (2026-12-24)

The project owner independently executed live manual PowerShell checks using an evaluation profile of `diet: veg`, `allergens: ["peanut"]`, `city: Bengaluru`, `budget: 500`. These results are recorded separately from the 181 automated tests and the agent-executed `scripts/verify-cart.ps1` run:

1. Added `D0618` — quantity `1`, total `INR 272`, version `1`.
2. Updated `D0618` quantity to `2` — total `INR 544`, version `2`, `exceedsDefaultBudget: true`.
3. Updated `D0618` quantity to `8` — total `INR 2176`, version `3`, `requiresHighValueApproval: true`, `exceedsDefaultBudget: true`.
4. Attempted to add `D1815` from another restaurant — rejected with `CART_RESTAURANT_CONFLICT`.
5. Retrieved the cart after rejection — quantity remained `8`, total remained `INR 2176`, version remained `3`.
6. Cleared the cart — total `INR 0`, version `4`, `checkoutEligible: false`.
7. Attempted `D0010` (peanut) — rejected with `ALLERGEN_CONFLICT`.
8. Attempted `D0002` (nonveg on vegetarian profile) — rejected with `DIET_RESTRICTED`.

### P5A-002 migration checksum and final review · 2026-12-24

Read-only check against `twiggy._prisma_migrations` confirmed all four migrations (`20261223000100_catalogue`, `20261223000200_identity`, `20261224000100_catalogue_reads`, `20261224000200_carts`) are finished and not rolled back. The hosted checksum for `20261224000200_carts` matched the local SHA-256 `94f3c82ea141c0ec5061898253dd6b075b4a9d94271f9e37b9e9105229e3fe5b`. No migrations or seeds were repeated. Remaining open limitations: K17 (live token expiration), K20 (live registered-user commerce), K21 (durable idempotency), K22 (registered cookie cart mutations).

## Phase 5B · 2026-12-24 · Codex

### Offline automation

`tests/checkout.test.ts` adds 55 cases to 181 existing tests. Vitest passed 236 across seven files. The deterministic transaction double in `tests/checkout-fixture.ts` models serial execution and injected failures. It exercises stale bindings, exact deadlines, address and safety changes, malicious descriptions, amounts 1999/2000/2001/2176, replay, competing writes and failures after order, lines, event, clearing and replay persistence. The Express registered-cookie approval test uses mock login, verification and logout. No live password, real human consent or provider expiration cycle was exercised.

### Hosted checks

The checkout migration checksum matched the single finished entry. Prisma status passed and read-only verification matched every field in 120 restaurants and 3,000 dishes. Runtime tests roll back synthetic rows and check all five RLS tables, ownerless and foreign access, denied writes, immutable purchases, uniqueness and clean pooled reuse. Commerce verified seven temporary profiles and revoked all seven. Cart A–K passed including three simultaneous additions and a 200/409 restaurant race. An initial database health probe returned unavailable. Later health probes connected without changing the timeout or permissions.

### Live simulated API evidence

Two successful checkout A-K runs created **two committed synthetic orders in total**, each for a different temporary evaluation identity. Each used one D0618 at INR 272. Before placement the restricted counts for order, line and event were 0/0/0. Concurrent keyed placement returned the same receipt twice with counts 1/1/1. The empty cart was version 2. Unkeyed reuse failed. A separate Express process returned the original keyed ADD and purchase despite intervening changes. A second user could neither place the first preview nor read its receipt. Missing confirmation, empty cart, quantity change, new dairy restriction, a short-lived expired confirmation and high-value placement without trusted approval were rejected. INR 2176 produced a challenge, repeated ordinary consent failed and bearer approval was refused. All four checkout credentials were revoked and rejected after revocation.

The second run also passed a restricted hosted rollback probe. The verifier injected an exception after the real placement callback wrote the replay and before Prisma committed. Counts returned to 0/0/0, the original version-1 cart still totaled INR 272 and the same confirmation and key succeeded afterward. The aborted purchase left no committed order. Offline tests separately injected intermediate faults. There were no live registered-user writes or new owner-performed manual checks.

### Reproduction

Run from the root using PowerShell with the configured restricted role and the existing migrations. Verification does not apply migrations or seed. The last three scripts create synthetic identities and the checkout script persists a simulated purchase. Start the server in a separate terminal after the build. Keep credentials and confirmation identifiers out of logs.

```powershell
npm.cmd run verify
npm.cmd run db:migrate:status
npm.cmd run db:verify
npm.cmd run test:runtime
npm.cmd run start -w @twiggy/server
# Second terminal
.\scripts\verify-commerce.ps1 -Port 4000
.\scripts\verify-cart.ps1 -Port 4000
.\scripts\verify-checkout.ps1 -Port 4000
```

### Final engineering gate

P5B-001 passed npm.cmd run verify including docs:check (22 documents, 52 decisions), typecheck, lint with zero warnings, format:check, test and production build. Cart A-K passed again after the last guard change. Git diff whitespace checks passed. Scanning 115 tracked and nonignored new files and 16 frontend static assets found no matches for configured credentials or tested secret patterns. No private environment file, generated client, build output or supplied dataset appeared in the Git file list. These scans check known values and patterns only.

## P5B-002 · 2026-12-24 · Codex

### Owner-performed manual verification in PowerShell

The owner independently exercised an evaluation profile in Bengaluru with vegetarian diet, peanut exclusion and a ₹500 default budget. This evidence is separate from Codex's two earlier scripted purchases, rollback fixtures and provider mocks.

| Owner action | Observed result |
|---|---|
| Add one D0618 | Version 1, ₹272 |
| Preview that cart | Version 1, ₹272, 43-character confirmation ID |
| Submit without confirmation | CONFIRMATION_REQUIRED |
| Submit the valid confirmation | One D0618, ₹272, PLACED |
| Reuse the consumed confirmation | CONFIRMATION_ALREADY_USED |
| Read the cart | Version 2, ₹0, checkoutEligible false |
| Add D0618 again | Version 3 |
| Preview and then set quantity to two | Version 4 |
| Submit the outdated preview | CART_CHANGED |
| Set quantity to eight | Version 5, ₹2,176, requiresHighValueApproval true |
| Preview and attempt ordinary placement | HIGH_VALUE_APPROVAL_REQUIRED |

The owner reported one successful simulated purchase. This exercise verified refusal of an unapproved high-value order. The successful registered approval path still has mocked evidence only. No bearer, confirmation value or personal identifier is recorded.

### P5B-002 engineering review and database checks

The read-only checksum comparison found one completed, unrolled-back entry for 20261224000300_checkout matching the [local SQL checksum](DATABASE.md). `npm.cmd run db:migrate:status` succeeded. `npm.cmd run db:verify` matched every source field for 120 restaurants and 3,000 dishes across six cities. `npm.cmd run test:runtime` passed restricted-role, RLS, cross-owner, immutable purchase, duplicate placement and pooled-session checks using rollback-only fixtures. No migration, seed, persistent checkout script or order cleanup ran during finalization.

A separate in-memory check used the existing checkout fixture, makeTxAdapter and createCartService for ADD, SET, REMOVE, REPLACE and CLEAR. For each operation, two concurrent identical keyed calls produced the same version-2 result and one replay record. Changing the expected version under that key caused IDEMPOTENCY_CONFLICT. After a new mutation, the original retry returned its old result without changing subsequent state. This supplemental check used the serial transaction double and is outside the Vitest count. The earlier hosted runs cover concurrent keyed ADD and placement, cross-process replay and rollback.

K21 is resolved for valid keyed operations. Scope is per authenticated owner and operation. Valid identical requests replay during retention. Expired keys conflict. With no key, a repeated ADD can increment twice unless the original expectedVersion is supplied. Unkeyed placement still consumes its confirmation only once.

### P5B-002 final gate

`npm.cmd run verify` passed strict TypeScript, lint, formatting, all 236 tests in seven files and production builds. Documentation validation was rerun after DEC-053 and checked 22 documents and 53 decisions. The 39-file staged review covered the schema, matching migration, API, shared contracts, checkout and cart code, tests, scripts and documentation. No private environment files, datasets, generated output or matching secrets were found in the proposed commit. Scans check configured values and patterns and cannot prove absence of every possible secret.
