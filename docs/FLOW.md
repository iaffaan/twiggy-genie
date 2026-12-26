# Execution flow

## Implemented · Phase 0

The sole entry point is [scripts/analyze_dataset.py](../scripts/analyze_dataset.py). Run it with Python 3.10+ from the repository root. Importing the module sets paths and field definitions without writing a report.

```mermaid
flowchart TD
  Main[Python main block] --> Analyze[Read three JSON arrays]
  Analyze --> Compare[Compare two CSV exports by ID]
  Compare --> Stats[Group counts and audit exceptions]
  Stats --> Render[Escape cells and render tables]
  Render --> Write[Write UTF-8 report under docs]
```

Every function below lives in `scripts/analyze_dataset.py`. None uses a database. The main block creates the report directory if absent, calls analyze, replaces only the generated report and prints its path. Read or write failures propagate to the shell. Review the report for discrepancies even when the process exits successfully.

| Function | Purpose and parameters | Returns | Caller and calls | I/O and other effects | Possible errors |
| --- | --- | --- | --- | --- | --- |
| analyze() | Load and summarize the v1 fixtures, detect description deviations and inspect case conflicts | Entire Markdown string | Main block → analyze → compare_csv, table, cell, JSON reader, Counter and mean | Reads JSON and indirectly CSV | File or encoding failure, malformed JSON, missing grouping keys, empty price list |
| compare_csv(kind, rows) | Match restaurant or dish JSON rows with the corresponding CSV by ID | CSV row count and sorted issue list | analyze → compare_csv → csv.DictReader and Counter | Reads one CSV | I/O or CSV errors. Numeric conversion mismatches become differences |
| table(headers, rows) | Convert pipe-separated column labels and iterable records into a Markdown table | Markdown string | analyze → table → cell | None | Invalid header or non-iterable row |
| cell(value) | Encode punctuation from a fixture value as numeric entities | Text for a table cell | analyze or table → cell → str and ord | None | String conversion failure for unsupported custom objects |

The audit expects the supplied v1 structure. It checks required values on these records but malformed structures can interrupt aggregation. It is not an ingestion validator.

## Planned features after Phase 1

### Startup and request handling

1. Backend loads validated configuration, constructs database access and shared policies, registers identity and commerce routes, registers tool schemas with the MCP transport, then becomes ready. The simulator resumes due transitions from persisted state.
2. Frontend renders the shell, restores the authenticated session, loads profile and live cart, then opens chat and owner-scoped tracking streams as needed. Keep server credentials off the browser.
3. Proposed middleware order is request correlation and redacted logging, origin and size checks, throttling, route-specific authentication, schema validation, owner checks, handler, response validation and error mapping. Public signup, login and evaluation minting have distinct input and abuse checks.
4. Login verifies credentials and creates a session. Evaluation minting writes a fresh user and profile and returns a bearer. Validate the principal again for each protected call. Reject expired credentials before business reads or writes.
5. An external client or Genie initializes MCP over Streamable HTTP, negotiates capabilities, completes initialization and uses tools/list. For tools/call, validate the typed arguments, invoke the shared service with the principal, read or update owner-scoped records, validate the result and return structured content.

### Conversation, cart and checkout

```mermaid
sequenceDiagram
  actor U as User
  participant G as Genie
  participant L as Gemini
  participant M as MCP
  participant S as Commerce and storage
  U->>G: Request or follow-up
  loop Bounded until answer or user input needed
    G->>L: History and allowed tools
    L-->>G: Text or proposed tool call
    G->>M: Validated call with bearer
    M->>S: Check policy and perform operation
    S-->>G: Structured result via MCP
  end
  G->>M: preview_order
  M->>S: Validate and store expiring preview
  M-->>G: Summary and confirmation ID
  G-->>U: Show preview
  U->>G: Explicit approval
  opt Total above INR 2000
    G-->>U: Request separate approval
    U->>G: Additional approval
  end
  G->>M: place_order with preview reference
  M->>S: Verify approvals and atomically consume preview
  S-->>G: Order ID and PLACED via MCP
  G-->>U: Receipt and tracking
```

- Stream readable progress and redacted tool summaries. When a reference is ambiguous, stop the loop and ask one focused question. On a text-only answer skip tool invocation. On denial or silence stop before placement.
- Search by city, cuisine, budget, diet, rating and ETA. Resolve selected menu IDs against storage. For add, edit or replacement, validate current profile, dish exclusions, quantity, restaurant and totals before writing. Increment cart version, invalidate old previews and refresh the live panel.
- Preview recomputes eligibility, address, delivery, ETA and total from storage. Placement repeats validation inside the transaction. Approval evidence and unresolved external-client details are in [security](SECURITY.md).
- Tracking reads the owner's order. Each simulator tick advances a due order through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Persist events before broadcasting. Check cancellation eligibility atomically and stop simulation on cancellation.
- Roll back failed mutations. Return structured errors for policy failures, validation, auth and stale versions. Ask for a corrected choice or fresh preview. On provider timeout stop safely and reconcile ambiguous writes before retrying.
- The [evaluation runner](EVALUATION.md) will load each case, mint a user, start Genie, capture MCP events, inspect state and aggregate independent assertions. It has no implementation yet.

## Session changes

### P0-001 · 2026-12-23 · Codex

- Files created — AGENTS.md, GEMINI.md, ARCHITECTURE.md, scripts/analyze_dataset.py and the 13 docs files individually listed in the [changelog](CHANGELOG.md).
- Files modified — README.md.
- Functions added — analyze, compare_csv, table and cell. Functions modified or removed from the previous repository — none.
- Previous execution flow — static files only. Updated flow — local offline comparison and Markdown generation. Application flow remains planned.
- Reason — reproducible analysis and cross-agent recovery before development. Related decisions DEC-001 through DEC-006, with DEC-003 through DEC-006 proposed.
- Actual verification — repeated generation produced identical SHA-256 values. Independent PowerShell comparison matched 31,320 fields. Node confirmed counts, 430 spice zeros and eight extra suffixes. No application tests run.

Append a session entry with these same fields at every change. For each new important function add its actual path, name, purpose, inputs, return, callers, callees, database interactions, side effects and errors.

### P1-001 · 2026-12-23 · Codex

- Files created — root manifests, lock, quality and environment configs, apps/web, apps/server, packages/shared, tests/foundation.test.ts and scripts/check-docs.mjs.
- Files modified — .gitignore, README.md, ARCHITECTURE.md and the documents in the [change history](CHANGELOG.md).
- Functions added — listed below. No existing application functions modified or removed.
- Previous flow — offline audit only. Updated flow — shared compilation followed by independent HTTP services and tests. The audit is unchanged.
- Reason — exercise the web/API contract before adding persistence. DEC-007 through DEC-013.
- Actual verification — see [test evidence](TESTING.md). All paths below have zero database interactions.

```mermaid
flowchart TD
  Root[npm run dev] --> Shared[tsc shared JS and declarations]
  Shared --> Both[concurrently]
  Both --> Next[Next App Router on 3000]
  Both --> Start[tsx watch index.ts]
  Start --> Env[Optional .env then parseEnv]
  Env --> App[createApp then listen on 4000]
  Env -->|invalid| Fail[Generic failure and exit code 1]
  App -->|bind error| Fail
  App -->|SIGINT or SIGTERM| Stop[Close listener and drain connections]
```

```mermaid
sequenceDiagram
  participant W as Home and HealthStatus
  participant F as getHealth
  participant A as Express
  participant Z as Shared Zod schemas
  W->>F: Mount or retry with abort signal
  F->>A: GET /health without cache
  A->>A: Finish logger, Helmet, CORS, JSON parser
  A->>Z: Parse status, service, time and package version
  Z-->>A: Validated health
  A-->>F: 200 JSON
  F->>Z: Parse received body
  F-->>W: Connected and version or unavailable
```

CORS can finish preflight early. Unmatched routes reach the JSON 404 middleware. Parser and handler failures skip to handleError. Completion logging runs on response finish. API version comes from apps/server/package.json at module load. Importing app.ts alone opens no socket.

| Function and file | Purpose and parameters | Returns | Caller and calls | I/O and other effects | Possible errors |
| --- | --- | --- | --- | --- | --- |
| apps/server/src/index.ts start() | Bootstrap process | void | Module entry → parseEnv → createApp → listen | Reads optional workspace .env, opens socket, registers signals | Configuration or listen failure → startupFailure |
| Same file startupFailure() | Hide startup details | void | Catch or server error event | Generic stderr and exit code 1 | Startup aborted |
| Same file shutdown() | Drain requests | void | Signal → server.close and closeAllConnections | Force close remaining sockets after ten seconds | Slow requests interrupted |
| apps/server/src/config/env.ts parseEnv(env) | Check process settings | Config | start or tests → schema.parse | Strips unrelated settings | Zod validation error |
| apps/server/src/app.ts createApp(config) | Assemble Express middleware and GET /health | Express app | start or tests → Helmet, cors, express.json and healthSchema.parse | Registers handlers, logs completion metadata and serves JSON | Validation failures enter error middleware |
| Same file handleError(err, req, res, next) | Map malformed and oversized JSON or unexpected failure | void | Express → sendError | Sends 400, 413 or 500 | Delegates if headers already sent |
| Same file sendError(res, status, error) | Check error envelope | void | Fallback or handleError → apiErrorSchema.parse | Writes JSON | Invalid internal shape throws |
| packages/shared/src/index.ts healthSchema.parse and apiErrorSchema.parse | Check unknown input | HealthResponse or ApiErrorResponse | API, client or tests → Zod | None | Invalid or extra fields rejected |
| apps/web/src/app/layout.tsx RootLayout({children}) and page.tsx Home() | Render shell and landing page | JSX | App Router → Home → HealthStatus | HTML and global styles | Rendering errors propagate to Next |
| apps/web/src/components/health-status.tsx HealthStatus() | Show loading, version or retry | JSX | React effect → getHealth | Aborts on cleanup or five seconds, updates live region | Failure exposes retry |
| apps/web/src/lib/health.ts getHealth(signal) | Request configured API | Promise of HealthResponse | Effect or test → fetch → healthSchema.parse | Browser HTTP | Timeout, invalid URL, network, HTTP or schema error |
| scripts/check-docs.mjs check(ok, message) | Flag structural violations | void | Module loops → check | Reads Markdown at module level, reports failures and sets exit code | Missing files or invalid links |

Root test and test:watch compile shared before Vitest discovers tests/foundation.test.ts. Tests call the app factory, Supertest manages temporary listeners and the web helper test opens a loopback port and restores environment state. A failing assertion fails the run. Verify runs documentation, type, lint, format, tests and production builds in sequence.

### P2-001 · 2026-12-23 · Codex

- Files created — packages/database, tests/database.test.ts and [DATABASE.md](DATABASE.md). See [inventory](CHANGELOG.md) for schema, certificate and tools.
- Files modified — root build and quality settings, server app and startup, documentation checker and the [project records](HANDOFF.md).
- Functions added — database functions below. Modified createApp and shutdown. No Phase 1 endpoints removed.
- Previous flow — process health only. Updated flow — optional connectivity probe plus separate operator commands. Web does not import database code.
- Reason — protect source fidelity and isolate remote writes from normal builds. DEC-014 through DEC-021.
- Actual verification — [test evidence](TESTING.md) covers inspection, deployment, both imports and live health.

```mermaid
flowchart TD
  Admin[admin.ts main] --> Load[loadDataset and checkSnapshot]
  Load --> Inspect[Read-only inspect]
  Inspect -->|deploy only| Deploy[Prisma migrate deploy]
  Inspect -->|seed| Tx[Repeatable read transaction]
  Inspect -->|verify| RO[Read only transaction]
  Tx --> Compare[Read supplied IDs and check conflicts]
  Compare -->|different fields| Abort[Rollback]
  Compare -->|missing only| Parents[Restaurant createMany]
  Parents --> Children[Dish batches up to 500]
  Children --> Verify[Read all supplied rows and compare]
  RO --> Verify
  Verify -->|mismatch| Abort
  Verify -->|match| Commit[Commit and report counts]
  Abort --> Close[Disconnect]
  Commit --> Close
```

```mermaid
sequenceDiagram
  participant C as HTTP client
  participant A as Express createApp
  participant P as Lazy Prisma client
  participant D as Session pooler
  C->>A: GET /health/db
  A->>P: ping with five second response deadline
  P->>D: SELECT 1 over verified TLS
  alt Result is 1
    D-->>P: Row
    P-->>A: true
    A-->>C: 200 ok connected
  else Missing config, failure or timeout
    A-->>C: 503 error unavailable
  end
```

Root dev, typecheck, test and build generate and compile the database workspace before server imports. Standalone web only needs shared. Source paths below are relative to packages/database/src except where noted. Administrative metadata commands use tsx. Import and verification run compiled dist/admin.js. Shell variables take priority over parsed root .env. The server's existing optional workspace .env loads first at startup.

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| admin.ts main() | Dispatch argv command | Promise | Root scripts → inspect, migrate, loadDataset or runCatalogue | CLI status and exit code | Catch reports safe categories only |
| env.ts connection(key) | Select a URL and validate target | URL | poolOptions or migrationUrl → parseEnv | Reads root file when present | Missing or unexpected values fail closed |
| env.ts migrationUrl(studio) | Require matching role and host | Administrative URL | inspect or prisma.config.ts → connection twice | Adds schema and certificate settings | Target mismatch stops CLI |
| env.ts poolOptions() | Build TLS pool settings | pg options | inspect or database → connection | Reads public CA | File or config error |
| inspect.ts inspect() | Check target and privileges | Target and relation flags | main, migrate or runCatalogue → pg Client | Metadata read in read-only transaction then close | Reject unknown target or failed connection |
| migrate.ts migrate(action) | Run deploy, status or Studio | Promise | main → inspect and local Prisma CLI | Deploy writes reviewed migration. Studio is privileged | Suppresses raw CLI text and fails on conflict or pending status |
| client.ts database() | Initialize once | PrismaClient | probe or runCatalogue → poolOptions and PrismaPg | Lazy connection on first query | Invalid settings or driver error |
| client.ts ping() and probe() | Share an in-flight probe | Promise of boolean | createApp handler → database and SELECT 1 | Read only, clear pending on settlement | Handler maps error or deadline to 503 |
| client.ts disconnect() | Release current client | Promise | runCatalogue finally or apps/server/src/index.ts shutdown → $disconnect | Drains pool | Shutdown records failure exit code |
| validate-dataset.ts loadDataset() | Load two JSON arrays | Catalogue | main or runCatalogue → validateDataset and checkSnapshot | Local file reads | Invalid input stops before write |
| validate-dataset.ts validateDataset(restaurants,dishes) | Check unknown arrays | Typed records | loadDataset or tests → Zod, ID sets | None | Invalid types, ranges, duplicate or orphan |
| validate-dataset.ts checkSnapshot(data), summarize(data), counts(values) | Compare snapshot and distributions | Statistics | loadDataset or verify → summarize → counts | Reports mismatched metrics | Unexpected IDs or counts abort |
| catalogue.ts runCatalogue(write) | Choose transaction mode | Promise | main → loadDataset, inspect, database, seed or verify, disconnect | Read-only unless explicitly seeding | Rollback on transaction error |
| seed.ts seed(tx,data) | Insert missing records | Inserted and skipped counts | runCatalogue → readCatalogue, missing, createMany and verify | Parent writes before dish writes | Conflict, count or comparison error aborts transaction |
| verify-database.ts readCatalogue(tx,data) | Select supplied IDs | Two arrays | seed or verify → findMany | Two database reads | Driver failures propagate |
| verify-database.ts missing(source,existing) | Compare by ID | Absent rows | seed or verify → isDeepStrictEqual | Reports conflicting ID | Duplicate or changed record aborts |
| verify-database.ts verify(tx,data) | Check full fidelity and specific IDs | Statistics | seed or runCatalogue → readCatalogue, missing, checkSnapshot | Database reads and summary | Missing, altered or orphan records fail |

### P2-002 / 2026-12-23 / Codex

Changed packages/database/prisma.config.ts and the checkpoint records. No new functions. Previously client generation supplied a fixed offline URL. It now omits the datasource by default, with an optional shell setting for offline tools. Administrative commands retain migrationUrl. DEC-022 records the reason. Generation passed in npm.cmd run verify. No migration or seed was run for this checkpoint.

## Phase 3 session · Codex · 2026-12-23

Extended the Phase 2 HTTP route chain after the public probes and before the 404 handler. Added a shared identity contract, server-mediated sessions, evaluation credentials and profile forms. Split the previous database connection path. packages/database/src/catalogue.ts runCatalogue now constructs its own maintenance client. API requests including ping use the restricted pool. No catalogue writes. See [lifecycle diagrams](AUTHENTICATION.md) and [migration](DATABASE.md).

```mermaid
sequenceDiagram
  participant C as Browser or evaluator
  participant R as identityRoutes
  participant V as authenticate
  participant D as store
  C->>R: GET or PATCH profile
  R->>V: Credentials
  alt Evaluation bearer
    V->>D: evaluation with digest
  else JWT
    V->>V: provider.verify via Supabase getUser
    V->>D: registered with verified subject
  end
  D-->>V: Active application owner or null
  V-->>R: res.locals.user or 401
  R->>D: profile with owner and optional validated patch
  D->>D: Transaction scope, RLS and owner predicates
  D-->>R: Allowlisted profile
  R-->>C: Private JSON response
```

Server paths below start at apps/server/src/auth, web paths at apps/web/src and database paths at packages/database/src.

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| web components/credentials-form.tsx CredentialsForm.submit | Validate email and password for signup or login | UI state | account signup and login pages call shared schema and lib/account.ts call | POST with credentials, inbox notice or navigation | feedback shows safe message |
| web lib/account.ts call, profile | Send path, method and optional JSON or profile patch | Response or parsed profile | forms and app/(account)/profile/page.tsx ProfilePage call fetch and profileResponseSchema.parse | A 401 triggers one shared refresh and retry for profile | AccountError on network or HTTP failure |
| web app/(account)/profile/page.tsx ProfilePage, save, logout | Load on mount, validate form and end session | Private form or redirect | useEffect and buttons call profileSchema, profile, call | No profile in static markup, PATCH or logout POST | Expired sessions redirect, other errors show feedback |
| routes.ts identityRoutes, limit | Mount config and optional services | Router | app.ts createApp calls rateLimit, schemas, provider, authenticate, store | Set no-store, enforce Origin, write and clear cookies | fail maps validation, forbidden and throttle responses |
| provider.ts auth, session, provider.signup and login | Translate credentials and configured origin to SDK calls | Session fields, confirmation, limit, rejection or null | auth routes call createClient, signUp or signInWithPassword | Supabase manages passwords and confirmation | Generic errors, no provider details returned |
| provider.ts provider.refresh, verify, logout | Use refresh cookie or access credential | Session, confirmed subject or success flag | routes call refreshSession, getUser and admin.signOut with local scope | Provider requests only, no privileged key | Null, false or sanitized request failure |
| routes.ts bearer, cookies, authenticate | Resolve one header or allowed cookie | Typed owner in locals | protect calls provider.verify then store.registered, or digest then store.evaluation | Credential verification before next | unauthorized returns 401 without fallback |
| tokens.ts newToken, digest, eligible, usable | Generate credential, hash string or check record timestamps and status | String or boolean | issuance, middleware and store call randomBytes, createHash or Date.now | Randomness and clock reads | Invalid status fails closed |
| database env.ts setting, connection, poolOptions and client.ts checkRole | Read shell then root file, validate target and actual role | Settings and connection gate | database and PrismaPg onConnect call pg metadata query | Lazy restricted pool | No administrative fallback |
| store.ts owner, tokenContext, location | Scope transaction by UUID or digest and map city | SQL completion or simulated location | store methods use set_config locally and centres | No session-wide identity | SQL failure rolls back |
| store.ts issue | Save validated profile, digest and expiry | Promise of completion | POST /api/eval/token calls randomUUID, owner, tokenContext and location | One transaction inserts user, profile, address and token in order, then route returns raw value | Unique conflict aborts all inserts |
| store.ts registered | Resolve verified subject | Identity or null | login, refresh, signup with session and middleware call set_config, advisory lock, findUnique and eligible | Create user and empty profile once on first access | Disabled user rejected |
| store.ts evaluation, revoke | Resolve or invalidate hash | Identity, null or completion | middleware and logout call tokenContext, findUnique, usable, owner, eligible and updateMany | Read matching credential or timestamp revocation | Expired or revoked credentials rejected |
| store.ts profile | Read or edit by verified identity and optional patch | Parsed view, city error or null | GET and PATCH call owner, findUnique, location, address create or update, profile update and profileResponseSchema | Transaction locks edits and computes completion from merged fields | Missing owner rejected, conflicting city returns 400, rollback on failure |
| server apps/server/src/app.ts handleError | Handle rejected async route or parser error | JSON error | Express calls sendError | Method, status and duration logged on finish | 400, 413 or generic 500 |
| scripts/verify-runtime.mjs verifyRuntime and scripts/verify-identity.ps1 Invoke-TwiggyCheck | Check restricted database and local HTTP with synthetic owners | Pass or failure status | Separate operator commands call pg or Invoke-RestMethod | Rollback SQL fixtures, revoke HTTP tokens | Suppress driver and credential details |

Session verification separates mocked services from hosted checks in [testing](TESTING.md).

### Registered browser journey reviewed on 2026-12-23

After CredentialsForm.submit succeeds, router.replace opens /profile. ProfilePage calls profile on mount, including reload and tab reopen. The browser sends the API cookies. authenticate verifies the access credential and store.registered resolves the same subject to its existing UUID. ProfilePage.save sends a validated PATCH. store.profile commits address and preference edits together.

ProfilePage.logout calls POST /api/auth/logout. The route clears both cookies at their original paths and requests local sign-out. The browser returns to /login. A subsequent protected load without a session fails its refresh attempt and redirects. Signing in again resolves the saved profile by the verified subject. The owner checked persistence, sign-out, access denial and return login. Live expiry remains untested.

## Phase 4 session · Codex · 2026-12-24

Added authenticated search and a transport-independent workspace to keep filters consistent for future callers. The existing identity router applies its Origin and no-store middleware before commerce. [Contracts and estimates](COMMERCE.md) describe fields. DEC-031 through DEC-037 explain the choices.

```mermaid
sequenceDiagram
  participant C as Client
  participant E as commerceRoutes
  participant A as Authentication and store
  participant S as catalogue
  participant P as Restricted Prisma
  C->>E: GET resource with filters
  E->>A: authenticate then profile
  A-->>E: Verified owner and stored preferences
  E->>S: search with resource, query and path ID
  S->>S: query and restrictions
  S->>P: read city candidates under local owner
  P-->>S: Selected restaurants with filtered dishes
  S->>S: distance, eligibility, estimate, price
  S->>S: Aggregate, sort, page and validate
  S-->>E: Allowlisted result or SearchError
  E-->>C: JSON
```

Paths under packages/commerce/src unless qualified.

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| apps/server/src/app.ts createApp and apps/server/src/commerce.ts commerceRoutes, register | Mount six GET paths after identity using injectable services | Express router and JSON | createApp calls commerceRoutes, each handler calls authenticate(services,true), repo.profile and search | Auth and owner-scoped profile reads | 401 on missing identity, SearchError mapping, handleError sanitizes unexpected failures |
| index.ts catalogue and search | Bind reader and policy, then consume trusted profile, resource, filters and path ID | Typed result | HTTP handler calls query, restrictions, read, matches, distance, eligibility, estimate, price, order and page | Reads candidates, calculates summaries and validates schemas | 422 for missing profile inputs or city conflict, absent throws 404 |
| index.ts query | Validate input and reconcile path and rating defaults | Parsed search options | search calls shared schemas in packages/shared/src/commerce.ts | Sets defaults only on parsed values | 400 invalid parameters or unsupported allergens |
| policy.ts restrictions and compatible | Intersect profile and requested diets, merge allergens, choose budget | Allowed categories, Jain requirement, exclusion set, cap | search calls restrictions then compatible | Pure calculation | Missing diet denied |
| repository.ts read | Apply owner, city, query and derived rules | Promise of candidate rows | search calls database transaction, set_config and restaurant.findMany with nested dish selection | Transaction-local scope, no catalogue writes | Driver failures propagate without client details |
| policy.ts distance, travel and estimate | Compute km from two points then travel and ETA from speed and prep | Kilometres and minute estimates | search and eligibility call helpers | Pure arithmetic | RangeError for invalid coordinates, speed or units |
| policy.ts price and unit | Check amount, distance, optional fee rate and quantity | Subtotal, delivery and estimated total | search and eligibility call price then unit | Checked integer operations | Invalid units or overflow rejected |
| policy.ts eligibility | Evaluate one dish, open flag, distance, query, restrictions and policy | Boolean and reason codes | search calls eligibility, price and estimate | Only a closed-only failure can be shown for informational browsing | Reject diet, allergens, price, spice, distance, ETA or total violations |
| index.ts normalize, matches, rank, sortKey, compare, order and page | Match names and order eligible rows by sort option and ID | Page with eligible counts | search uses stable comparator and slices results last | Sorts local arrays | Empty pages allowed |
| scripts/verify-commerce.ps1 Invoke-Commerce and Assert-Commerce | Compare local API with independent source calculations | Summary by profile | Script calls local endpoints and reads supplied JSON | Creates isolated evaluations then revokes in finally | Sanitized stage failure |
| scripts/verify-runtime.mjs verifyRuntime | Check effective grants and city scope | Pass or failure | npm.cmd run test:runtime calls pg | Synthetic Pune owner reads city, switches owner then rolls back | Denied description access and clean pooled reuse required |

Session verification is recorded in [testing](TESTING.md). No registered profiles were changed. The temporary Phase 3 API was stopped to free port 4000. The live commerce check used a separate compiled server on port 46149 and stopped it afterwards.

### P4-001 sample regression follow-up

In tests/sample-intent.test.ts the offline Vitest case calls loadDataset and expectedDishes(data). This pure function joins source IDs, filters eligible rows and independently calculates spherical distance and ETA. It returns sorted expected dish fields. Supertest calls the Express route with injected identity storage and an in-memory reader. Validation errors, a partial dataset or any response mismatch fail the test. No hosted writes occur. See [owner evidence](TESTING.md).

### P4-002 authentication review

No execution paths changed during publication. Production apps/server/src/index.ts calls createApp(config) without test overrides. In apps/server/src/commerce.ts all six routes run authenticate(services, true). For registered access, apps/server/src/auth/provider.ts calls Supabase getUser before store.registered maps the subject. Evaluation access uses store.evaluation to check the presented token digest, expiry and revocation. Both branches populate res.locals.user. store.profile checks that owner's identity kind and active state. The commerce reader sets twiggy.owner from the resolved profile UUID inside its restricted transaction. The query schema rejects userId. See [coverage limits](KNOWN_ISSUES.md) K20.

## Phase 5A session · Antigravity · 2026-12-24

Added persistent single-restaurant cart management, deterministic safety validation, atomic dish replacement, optimistic versioning and RLS-protected `carts` and `cart_items` tables. All business logic lives inside `packages/commerce/src/cart/` independently of Express, Next.js, Gemini and MCP. Express mounts `cartRoutes` after `commerceRoutes` and adds `DELETE` to CORS `methods`.

```mermaid
sequenceDiagram
  participant C as Client
  participant R as cartRoutes
  participant A as authenticate and store
  participant S as createCartService
  participant D as prismaCartStore
  participant P as PostgreSQL (RLS)
  C->>R: GET/POST/PATCH/DELETE /api/cart...
  R->>A: Verify bearer or HttpOnly cookie
  A-->>R: res.locals.user + current Profile
  R->>S: Call cart method with Profile and untrusted input
  S->>S: Strict Zod input validation
  S->>D: transact(owner, { mutate })
  D->>P: set_config('twiggy.owner', owner, true)
  opt mutate = true
    D->>P: pg_advisory_xact_lock(owner, 2)
  end
  D-->>S: Locked CartRecord and CartItemRow[]
  S->>S: Version check, restrictions, safety, restaurant, budget
  S->>D: Persist items + cart version + 1 (if material change)
  D->>P: Commit or rollback on error
  S-->>R: Validated CartResponse or CartError
  R-->>C: JSON response or structured error
```

```mermaid
flowchart TD
  Add[POST /api/cart/items or replace] --> Ver{expectedVersion OK?}
  Ver -- no --> C409[409 CART_VERSION_CONFLICT]
  Ver -- yes --> Restrict[Intersect diet, union allergens, min explicitBudget]
  Restrict --> Fetch[Fetch authoritative dish and restaurant under RLS]
  Fetch --> Eligible{Open, city match, diet, allergens ok?}
  Eligible -- no --> Fail[404 DISH_NOT_FOUND or 422 safety error]
  Eligible -- yes --> Rest{Matches cart restaurant or cart empty?}
  Rest -- no --> R409[409 CART_RESTAURANT_CONFLICT]
  Rest -- yes --> Qty{Quantity 1..50 and <= existing on replace?}
  Qty -- no --> Q400[400 INVALID_QUANTITY]
  Qty -- yes --> Totals[Compute subtotal + 1 delivery fee + max prep ETA]
  Totals --> Bud{total <= explicitBudget?}
  Bud -- no --> B422[422 EXPLICIT_BUDGET_EXCEEDED]
  Bud -- yes --> Write[Write cart_items + update carts version+1]
```

What these pieces do in plain language:
- **Advisory transaction lock**: like taking a single ticket at a deli counter for your user ID so two simultaneous taps on "Add to cart" wait their turn in PostgreSQL instead of overwriting each other.
- **Separate cart and catalogue reads**: `cart_items` are loaded independently from `dishes` and `restaurants` so changing your profile city never crashes `GET /api/cart` — hidden items simply show up as unavailable so you can delete them safely.
- **Optimistic version (`expectedVersion`)**: every real cart change increases `version` by 1. Sending an old version fails with HTTP `409` so stale screens or agents never overwrite newer edits.

Paths under `packages/commerce/src/cart` unless qualified.

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| `apps/server/src/cart.ts` `cartRoutes`, `parseExpectedVersion`, `sendCartError` | Mount six `/api/cart` routes, parse optional `expectedVersion` from query/body, format `CartError` | Express router and JSON | `createApp` mounts after `commerceRoutes`; handlers call `authenticate(services, true)`, `repo.profile` and `CartService` | Auth, profile reload and HTTP error mapping | 400 invalid/conflicting input, 401 unauthenticated, `CartError` statuses |
| `service.ts` `createCartService` | Bind `CartStore` and `Policy` into `getCart`, `addItem`, `setItemQuantity`, `removeItem`, `replaceItem`, `clearCart` | `CartService` | `cartRoutes` (or future MCP tools) call service methods with trusted `Profile` | Transactional cart reads/writes; version +1 on material changes only | `CartError` (400/404/409/422) |
| `validation.ts` `validateProfileForCartMutation`, `effectiveCartRestrictions`, `narrowDiet` | Validate delivery location/diet; intersect diets, union normalized allergens, take `min(explicitBudget)` | `CartRestrictions` | `service.ts` calls before every mutation and revalidation | Pure checks; never weakens profile or existing cart restrictions | `PROFILE_INCOMPLETE`, `LOCATION_UNAVAILABLE` |
| `validation.ts` `checkDishSafety`, `assertDishEligibleForCart` | Check city, `is_open`, diet (`compatible()`), normalized allergens and metadata completeness | Safety flags or verified dish/restaurant | `pricing.ts` for revalidation; `service.ts` for mutations | Pure checks; unknown allergen metadata fails closed when exclusions exist | `DISH_NOT_FOUND`, `RESTAURANT_CLOSED`, `DIET_RESTRICTED`, `ALLERGEN_CONFLICT`, `LOCATION_UNAVAILABLE`, `CART_ITEM_UNAVAILABLE` |
| `validation.ts` `validatePositiveQuantity`, `validateAddedQuantity` | Enforce whole integers `1..50` and prevent cumulative overflow | Valid integer | `service.ts` on add, set and replace | Pure checked arithmetic | `INVALID_QUANTITY` (400) |
| `pricing.ts` `calculateDeliveryForCart`, `buildCartResponse`, `assertProposedBudget` | Compute item subtotals, single delivery fee, `max(prep_minutes) + travel` ETA, budget flags, `> 2000` approval flag, warnings and `checkoutEligible` | Validated `CartResponse` | `service.ts` calls `policy.ts` `distance`, `estimate`, `price` and `cartResponseSchema.parse` | Pure calculation; zero totals and null ETA on empty carts | `EXPLICIT_BUDGET_EXCEEDED`, `RangeError` on overflow |
| `repository.ts` `prismaCartStore.transact`, `makeTxAdapter` | Run transaction with `set_config('twiggy.owner', ...)`, optional `pg_advisory_xact_lock(owner, 2)` and up to 3 retries on `P2034`/`40001`/`40P01` | Callback result | `service.ts` calls `getOrCreateCart`, `listItems`, `findDishesByIds`, `findRestaurantById`, `upsertItem`, `updateItemQuantity`, `deleteItem`, `deleteAllItems`, `updateCart` | Transaction-local RLS reads/writes on `twiggy.carts` and `twiggy.cart_items` | Rolls back on any error; retries transient conflicts |
| `scripts/verify-cart.ps1` | Live PowerShell verification of Scenarios A–K against running API using isolated evaluation users | Console PASS/FAIL summary | Operator command invoking HTTP endpoints and PowerShell Jobs for Scenario K | Creates temporary eval users and revokes all tokens in `finally` | Throws sanitized stage failure on mismatch |
| `scripts/verify-runtime.mjs` | Extended restricted-role and RLS verification for `carts` and `cart_items` plus pooled reuse | Pass or exit code 1 | `npm.cmd run test:runtime` | Creates synthetic fixture rows inside rolled-back transaction | Fails on any grant/RLS/isolation leak |

### P5A-002 final review · 2026-12-24 · Antigravity

No execution paths changed during finalization. Reviewed transaction boundaries (`twiggy.owner` local scope + `pg_advisory_xact_lock(owner, 2)`), monotonic cart versioning, atomic replacement rollback/merging, concurrent mutation serialization, dietary/allergen guardrails (including unknown-metadata fail-closed behavior), explicit budget persistence (`Math.min`), cross-user isolation, least-privilege grants, stale cross-city handling, checked integer INR math and error sanitization. Confirmed `checkoutEligible` indicates eligibility to proceed to **checkout preview only** — never authorization to place an order (`DEC-046`). See owner-performed manual verification and migration checksum match in [TESTING.md](TESTING.md).

## P5B · 2026-12-24 · Codex

See the [checkout contract and transaction sequence](CHECKOUT.md). All paths in the following table are relative to packages/commerce/src unless qualified. Errors leave the transaction callback and cause Prisma to roll back. The API never logs request bodies.

```mermaid
flowchart TD
  Auth[authenticate] --> Handler[orderRoutes]
  Handler --> Preview[preview]
  Handler --> Confirm[confirm]
  Handler --> Reauth[Supabase login and subject verification]
  Reauth --> Approve[approve]
  Handler --> Place[place]
  Handler --> Receipt[receipt]
  Preview & Confirm & Approve & Place & Receipt --> Locks[locked with local owner]
  Locks --> Replay{Already placed with same key?}
  Replay -->|Yes| Result[Stored response]
  Replay -->|Placement miss| Resolve[resolve and snapshot]
  Resolve --> CAS[Conditional consumption]
  CAS --> Buy[purchase and reset cart]
  Buy --> Save[Save optional replay and commit]
  Locks --> Read[Receipt reads stored lines]
  Locks --> Other[Preview creation or challenge transitions]
  Other --> Check[Reload and validate before write]
```

| Function | Purpose and parameters | Returns | Caller and calls | I/O and other effects | Possible errors |
|---|---|---|---|---|---|
| apps/server/src/orders.ts · orderRoutes, safe | Register authenticated handlers with config, services and checkout instance | Express router and wrapped handlers | apps/server/src/app.ts createApp mounts after identityRoutes. Calls authenticate and checkout methods | Cookie writes pass origin check, response is no-store. Approval rate limited | Reject query input, map CartError to code and safe message. Unknown failures go to handleError |
| checkout/transaction.ts · locked, current | Serialize work for owner and reload current user | Callback result, profile, subject and revision timestamps | Checkout and cart/repository.ts prismaCartStore.transact call database and tx.user.findUnique | Local owner, locks 1 then 2, read committed. Callback success commits once | Missing or inactive account, lock timeout or write failure aborts |
| cart/service.ts · mutate, hydrate | Parse mutation, recheck profile and fill lines using live catalogue | Cart response | Cart methods call current, replay, makeTxAdapter, buildCartResponse and cart/pricing.ts assertProposedCart | Successful material changes increment version | Guard every proposed line on add, increase or replacement. Allow stale removal |
| checkout/transaction.ts · replay, digest, seconds | Normalize parsed payload, operation and optional owner key, bound TTL and hash inputs | Original typed success or callback result | mutate and place call findUnique before version or consumption checks and create after work | Successful response stored atomically, including no-op success | 400 malformed key, 409 expired or changed request. No written result after rollback |
| checkout/preview.ts · snapshot, display | Validate owner, cart, optional version and prior binding. Project typed summary with deadline and secret | State for the transaction or public preview | preview and resolve call current, makeTxAdapter, effectiveCartRestrictions, buildCartResponse and assertProposedCart | Reads scoped catalogue, compares revisions, restrictions and summary | Empty, unsafe, stale or incomplete state fails before purchase |
| checkout/service.ts · checkout, preview, secret | Accept identity and optional expectedCartVersion. Use server clock and cryptographic randomness | Expiring summary | orderRoutes calls preview, then snapshot and display | Invalidate older pending previews and create one digest in the same transaction | Invalid fields or failed save leave earlier state intact |
| checkout/service.ts · confirmation, resolve | Parse strict input, find by digest and owner, check lifetime twice and revalidate | Preview, live state, current time and conditional update filter | confirm, approve and place call snapshot | No state transition yet | Invalid, consumed, replaced, expired or changed previews stop here |
| checkout/service.ts · confirm, approve | Record first high-value consent, then match amount, challenge digest and trusted subject | Challenge, then APPROVED | orderRoutes runs provider.login, verify and logout before approve. Each method calls resolve | Conditional one-time updates, no extension | Repeated transitions, mismatched subject or evidence denied |
| checkout/service.ts · place, purchase | Accept identity, confirmation and optional key | Frozen receipt | place calls replay, resolve, orderPreview.updateMany and purchase. Uses order.create, orderItem.createMany and orderEvent.create | Consume, save PLACED, call deleteAllItems and updateCart, reset temporary restrictions and increment version | Missing extra approval, wrong delete count or any write failure rolls everything back |
| checkout/service.ts · receipt | Project order UUID for one owner | Original receipt | GET calls receipt, order.findUnique and receiptSchema.parse | Reads snapshots sorted by dish ID, omits street and coordinates | Missing, foreign and invalid IDs share 404 |

### Session-specific changes

Codex reviewed Antigravity's P5A-002 version checks, rollback, lock 2 and cart policies. The earlier GET could combine a version and rows from separate commits. Middleware profile data could age before the cart lock. Shared ordered locks and a fresh profile now cover both reads and mutations. The safety check rejects mismatched restaurants, unknown restrictions and changes that invalidate another line. Reused the existing price, ETA, replacement and ownership logic. Added shared checkout contracts, a restricted additive migration, HTTP handlers, service and transaction modules, isolated failure tests, hosted runtime probes and a PowerShell verification entry point. DEC-047 through DEC-052 explain why.

### P5B-002 final review · 2026-12-24 · Codex

Execution paths are unchanged. Reviewed orderRoutes, checkout.resolve, confirm, approve, place, purchase, receipt and the shared locked and replay helpers against the migration and [verification evidence](TESTING.md). The owner exercised the rejection paths and ordinary placement independently. The Phase 6 external approval requirement remains a design task.

## Phase 5C session · 2026-12-24 · Google Antigravity (Gemini Helium, Extra High)

Added explicit order lifecycle state machine, persistent `order_events` metadata, hardened `SECURITY DEFINER` simulator worker `twiggy.advance_due_orders(...)`, `BEFORE UPDATE` trigger `twiggy.enforce_order_update()`, paginated history (`GET /api/orders`), live tracking (`GET /api/orders/:orderId/tracking`), transactional cancellation (`POST /api/orders/:orderId/cancel`), and restart-safe chained `setTimeout` simulator started from `apps/server/src/index.ts`. Preserved `POST /api/orders` and `GET /api/orders/:orderId` as immutable Phase 5B receipts.

```mermaid
sequenceDiagram
  participant S as Server runtime.ts
  participant W as createOrderSimulator
  participant DB as PostgreSQL
  participant C as Client
  participant R as orderRoutes
  participant L as OrderLifecycleService
  S->>W: start() on listening event
  W->>DB: Immediate catch-up tick -> advance_due_orders()
  DB->>DB: Partial index + FOR UPDATE SKIP LOCKED + insert order_events
  loop Every SIMULATOR_POLL_INTERVAL_MS (chained, non-overlapping)
    W->>DB: advance_due_orders(batch, statement time, compatibility delays)
  end
  C->>R: GET /api/orders/:id/tracking
  R->>L: trackOrder(owner, orderId)
  L->>DB: locked(RepeatableRead) -> order.findUnique with items and events (RLS)
  L-->>C: orderTrackingSchema (live status, timeline, immutable snapshots)
  C->>R: POST /api/orders/:id/cancel { reason? } + Idempotency-Key
  R->>L: cancelOrder(owner, orderId, body, key)
  L->>DB: locked() -> replay() -> read status -> conditional UPDATE -> insert CANCELLED event
  L-->>C: orderTrackingSchema (CANCELLED) or 409 conflict
  S->>W: SIGINT/SIGTERM -> stop() clears timer & awaits in-flight tick
  S->>DB: disconnect()
```

```mermaid
flowchart TD
  Cancel[cancelOrder] --> Replay{Keyed replay hit?}
  Replay -- yes --> ReturnOld[Return stored OrderTracking]
  Replay -- no --> Read[Read status via receipt_read RLS]
  Read --> Exists{Exists & owned?}
  Exists -- no --> E404[404 ORDER_NOT_FOUND]
  Exists -- yes --> Allow{PLACED or ACCEPTED?}
  Allow -- no --> E409[409 ALREADY_CANCELLED / ALREADY_DELIVERED / NOT_CANCELLABLE]
  Allow -- yes --> CAS[UPDATE orders SET status=CANCELLED WHERE status=current]
  CAS -- count=1 --> Ev[INSERT order_events CANCELLED seq 2 or 3]
  Ev --> Store[Save optional replay & commit]
  CAS -- count=0 --> Retry{Attempt < 2?}
  Retry -- yes --> Read
  Retry -- no --> E409
```

Paths under `packages/commerce/src/lifecycle` unless qualified.

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| `state-machine.ts` `canTransition`, `assertValidTransition`, `assertCanCancel`, `eventSequenceForTransition`, `isCancellationEligible`, `isTerminalStatus`, `nextSimulatorStatus` | Define strict linear transitions, source rules and cancellation cutoff (`PLACED`/`ACCEPTED` only) | Boolean, sequence `1..5` or next status | `service.ts` and `simulator.ts` | Pure functions | `INVALID_ORDER_TRANSITION`, `ORDER_NOT_CANCELLABLE`, `ORDER_ALREADY_DELIVERED`, `ORDER_ALREADY_CANCELLED` |
| `simulator.ts` `validateSimulatorSchedule`, `readSimulatorSchedule`, `readSimulatorConfig`, `stageDeltas`, `initialTransitionAt` | Validate `SIMULATOR_*` env settings (default `15/30/60/90`, poll `2000ms`, batch `20`) and derive stage deltas | Validated config / schedule / `Date` | `apps/server/src/runtime.ts`, `checkout/service.ts` `purchase` | Pure validation (keeps `apps/server/src/config/env.ts` unchanged for Phase 1 test compatibility) | Throws on invalid bounds or non-increasing offsets |
| `simulator.ts` `advanceDueOrders`, `createOrderSimulator` | Call `twiggy.advance_due_orders(...)` in bounded catch-up passes via chained unref'd `setTimeout` | `AdvancedOrderTransition[]` / simulator handle | `apps/server/src/runtime.ts` `startServer()` and `shutdown()`; tests inject `advance` and `clock` | Advances due orders with only linkable order ID, statuses and instant returned; drains cleanly on stop | Logs redacted `simulator_error` via `onError` |
| `service.ts` `createOrderLifecycleService` (`listOrders`, `trackOrder`, `cancelOrder`) | Paginated owner history, live tracking timeline, and atomic cancellation with optional `Idempotency-Key` | Validated `OrderHistoryResponse` or `OrderTracking` | `apps/server/src/orders.ts` (future MCP `track_order`/`cancel_order`) calls `locked()`, `replay()`, `tx.order.*`, `tx.orderEvent.create` | Owner-scoped RLS reads, conditional cancel update + event insert atomically | `400 INVALID_ORDER_ID`/`INVALID_REQUEST`/`INVALID_CANCEL_REQUEST`, `404 ORDER_NOT_FOUND`, `409` state/idempotency conflicts |
| `apps/server/src/orders.ts` `orderRoutes` | Mount `GET /api/orders`, `GET /api/orders/:orderId/tracking`, `POST /api/orders/:orderId/cancel` alongside all 5 Phase 5B routes | Express router | `apps/server/src/app.ts` `createApp` | Cookie/bearer auth, `no-store`, optional `Idempotency-Key`, strict query rules (`allowQuery` for `GET /orders` only) | Maps `CartError` safely |
| `apps/server/src/runtime.ts` `startServer`, `shutdown` | Read `readSimulatorConfig(process.env)`, start simulator after `listen()` (when enabled) and await `simulator.stop()` before `disconnect()` | `void` | Process entrypoint | Immediate restart catch-up tick + graceful drain | Redacted stderr on startup/simulator failure |
| `packages/commerce/src/checkout/service.ts` `checkout`, `purchase` | Schedule newly created orders (`updatedAt`, `nextStatus='ACCEPTED'`, `nextTransitionAt`, `simulationAccelerated=true`) | Immutable `Receipt` | `orderRoutes` `POST /api/orders` | Preserves `orderEvent.create({ orderId, status: 'PLACED', created })` with DB defaults | Same transactional rollback as Phase 5B |
| `scripts/runtime-checkout.mjs` `verifyCheckout` | Verify 5C column locks, `advance_due_orders` grants and limited output, `enforce_order_update` trigger, denied direct simulator event inserts and RLS cancel block at `PREPARING` | Pass/throw | `scripts/verify-runtime.mjs` | Runs inside rolled-back transaction | Fails on any grant/trigger/RLS regression |
| `scripts/verify-order-lifecycle.ps1` | Live PowerShell 5.1 verification of Scenarios 1–14 (tracking to `DELIVERED`, concurrent cancel `200,409`, terminal `CANCELLED`, cross-user denial, immutable receipt, history pagination) | Console PASS/FAIL | Operator command | Persists 2 synthetic orders; revokes temporary eval tokens in `finally` | Throws sanitized stage failure |

## Phase 5C independent review session · Codex · 2026-12-24

Google Antigravity (Gemini Helium, Extra High) implemented the lifecycle above. Codex reviewed it against the live schema and corrected the following execution paths. The original function accepted time and delays from its caller. This could make a pending order eligible early. The original cancellation insert policy allowed a history row based on its shape alone. The corrective migration checks the order in both directions, so a customer reading history sees a genuine change.

```mermaid
flowchart TD
  P[Validated checkout] --> S[Insert PLACED with first deadline and three delays]
  S --> L[Write lines and initial event]
  W[Listening event then bounded poll] --> D{Due by PostgreSQL statement time?}
  D -->|No| Wait[Wait for next poll]
  D -->|Yes| Row[Lock available rows and step once]
  Row --> E[Write status and matching event]
  C[Verified owner and optional replay] --> U[Conditional cancel from PLACED or ACCEPTED]
  U -->|Won| R[Check event against cancellation under RLS]
  U -->|Lost| Retry[Re-read and retry once or reject]
  L --> T{Deferred event check}
  R --> T
  E --> T
  T -->|Matches| Commit[Commit order and history]
  T -->|Missing or inconsistent| Abort[Roll back]
```

Paths in commerce are relative to `packages/commerce/src`. SQL names below live in [20261224000500_lifecycle_guards](../packages/database/prisma/migrations/20261224000500_lifecycle_guards/migration.sql).

| Function and file | Purpose and inputs | Output | Caller and calls | Effects | Errors |
| --- | --- | --- | --- | --- | --- |
| `apps/server/src/runtime.ts` startServer, failureEvent, shutdown | Parse environment and prepare optional worker | HTTP server and idempotent shutdown handle, safe error fields | `apps/server/src/index.ts` calls startServer, which calls parseEnv, readSimulatorConfig, createApp and createOrderSimulator | Starts polling on listening. SIGINT or SIGTERM drains HTTP and worker then disconnects | Bind failure reports stage, PID, port and allowlisted code. No success event on EADDRINUSE |
| `checkout/service.ts` purchase | Persist confirmed receipt with validated schedule | Transactional writes | Checkout calls initialTransitionAt, stageDeltas, order.create, orderItem.createMany and orderEvent.create | PLACED event seals lines. First deadline and remaining delays survive restart | Any failure rolls back confirmation consumption, cart changes and purchase |
| `lifecycle/simulator.ts` poll, tick, runPasses, advanceDueOrders, advanceBatch | Share one active tick and bound batch size and passes | Transition summaries | start calls poll then tick. runPasses calls advanceDueOrders, which delegates to advanceBatch on the shared database client | Polls immediately then chains one unref timer. Stop invalidates the generation, clears timer and waits for active work | Failed background call reports simulator_error. Stop prevents another pass |
| SQL advance_due_orders | Bounded limit, legacy time and interval parameters | Order ID, prior and new statuses, instant | advanceBatch calls the definer. It checks statement_timestamp(), takes SKIP LOCKED rows and uses stageSeconds | Optional owner context narrows selection. One step and event per selected row in a statement | Invalid parameters rejected. Failure aborts the batch |
| SQL require_transition_event | Inspect OLD and NEW at deferred trigger time | Trigger completion | order_transition_has_event checks order_events after checkout, worker or cancel | Verifies state, predecessor, reason and instant. RLS also checks cancellation sequence and actual cancelled state | Missing event raises 23514. Unauthorized insert fails with 42501 |
| `lifecycle/service.ts` trackOrder and cancelOrder | Verified identity, canonical order UUID and strict cancellation input | Validated tracking response | orderRoutes calls services. `checkout/transaction.ts` locked sets local owner and locks 1 then 2. loadOrderWithDetails and projectTracking build the result | Tracking uses RepeatableRead across related queries. Cancellation uses ReadCommitted for replay and conditional retry | Foreign or missing 404. State conflicts 409. Failure to write history aborts changes |
| `packages/shared/src/time.ts` formatCustomerTime | Date instant and optional IANA zone | Localized display string | Tests and future presentation callers use Intl.DateTimeFormat | Defaults to Asia/Kolkata without changing the instant | Invalid dates or zones raise RangeError |
| `scripts/verify-lifecycle-restart.mjs` verify and childMain | Loopback port, restricted runtime and one fresh evaluation user | Stage assertions and exit status | Operator invokes verify, which forks childMain twice. startServer and createOrderSimulator run with scoped advancement on restart | Locks only the test order during downtime. Checks pg_blocking_pids before releasing to the replacement | Sanitized stage failure. Finally closes guard, attempts logout and stops test child |

### Time through the system

`apps/server/src/auth/routes.ts` issues evaluation deadlines from epoch time. `auth/tokens.ts` eligible and usable reject expiration at equality. Registered access verification belongs to Supabase. `checkout/service.ts` resolve compares instants and requires the persisted expiry to be later than consumption. `checkout/transaction.ts` replay checks the stored deadline. Tracking converts each Date via toISOString() to UTC with Z. Clock comparisons use instants even when local midnight falls between placement and acceptance. Future customer tracking, frontend and AI responses use Asia/Kolkata. Future restaurant hours and time-of-day logic use restaurant-local IANA rules.

Rollback probes in `scripts/runtime-checkout.mjs` verifyCheckout and verifyCancel passed for premature worker calls, missing or fabricated cancellation history, late lines and both legitimate cancellation paths. The [test record](TESTING.md) separates hosted, mocked and owner-run evidence.

## P5C-002 final completeness audit · Google Antigravity · 2026-12-24

Re-verified every Phase 5C entry point and call chain directly against source files (`apps/server/src/index.ts`, `runtime.ts`, `app.ts`, `orders.ts`, `packages/shared/src/lifecycle.ts`, `time.ts`, `packages/commerce/src/lifecycle/{state-machine,simulator,service,index}.ts`, `packages/commerce/src/checkout/service.ts`, `transaction.ts`) and both SQL migrations (`20261224000400_order_lifecycle`, `20261224000500_lifecycle_guards`). Confirmed zero broken exports, zero missing route registrations, zero unintegrated corrective paths, and exact `order_items` sealing before `order_events` creation inside `purchase()`. Confirmed `listOrders` is already serialized against same-owner inserts by advisory locks `1` and `2` in `locked()` with immutable `order_items`. No production files modified during `P5C-002`.

## Phase 6A session · OpenAI Codex · 2026-12-24

The Express application now serves [stateless MCP](MCP.md). Authentication runs before parsing a protocol body. The REST parser and cookie CORS configuration stay on the existing paths. This session added the factory, HTTP adapter, SDK dependencies, restricted evaluation resolution, optional Host/Origin settings, client verification and tests. No service or migration changed.

```mermaid
sequenceDiagram
  participant C as Official client
  participant E as Express /mcp
  participant A as Evaluation store
  participant S as SDK server per exchange
  loop Each HTTP exchange
    C->>E: POST with bearer and protocol metadata
    E->>E: Validate Host, Origin, query and limits
    E->>A: Resolve digest, expiry, revocation and active owner
    alt Missing or unusable credential
      E-->>C: 401 Bearer
    else Authorized
      E->>E: Check media, parse bounded JSON, freeze owner context
      E->>S: createMcpHandler and toNodeHandler
      alt 2025 initialize or notification
        S-->>C: Negotiation or 202 acknowledgment
      else 2026 server/discover
        S-->>C: Modern capabilities
      else tools/list
        S-->>C: Empty tools
      end
      E->>E: Close exchange, abort signal, clear timer and release slot
    end
  end
```

Paths relative to apps/server/src unless marked.

| File and function | Purpose and inputs | Output | Caller and calls | Effects | Failure handling |
| --- | --- | --- | --- | --- | --- |
| index.ts entry and runtime.ts startServer | Environment and optional worker | Server and shutdown handle | Entry loads local environment then parseEnv, createApp, listen | Starts simulator on listening only | Existing sanitized startup diagnostics |
| config/env.ts parseEnv | Validate optional comma-separated authorities and origins | Config | startServer calls Zod | No private values go to the web | Invalid config stops startup |
| app.ts createApp | Config, version and optional test services | Express app | startServer installs helmet, app.all and mcpEndpoint before REST middleware | Logs method, status and duration | Scoped MCP errors stay separate from REST |
| mcp/http.ts mcpEndpoint and boundary | Config, server version and repository | Express middleware chain | createApp calls boundary, rateLimit and cors | Host and Origin checks, no-store, preflight handling | Invalid authority or origin 403, query 400, flooding 429 |
| auth/routes.ts evaluationIdentity and auth/store.ts evaluation | Request and restricted store | Verified evaluation identity or null | processRequest and REST authenticate use bearer, opaque, digest, tokenContext, usable, owner and eligible | Transaction-local digest and owner on each check | Null maps to 401, unexpected failures reach sanitized error handling |
| mcp/http.ts processRequest | Validated peer and bearer | HTTP result or empty acknowledgment | Invokes evaluationIdentity, express.json, createMcpHandler, toNodeHandler and handler.fetch | Creates UUID and AbortController. Captures only frozen owner and bound profile loader. Strips auth and cookie headers before SDK dispatch | Rejects bad media, invalid batch, busy or expired exchange. On close signals abort. Finally closes handler and releases capacity |
| mcp/server.ts createMcpServer | Version, immutable RequestContext, optional fixture registrar | New McpServer | Factory passed to SDK. Calls registrars for implemented names only | SDK owns initialization, negotiation, dispatch and discovery. No production tool registrations | SDK handles unsupported RPC and schema errors |
| mcp/server.ts toolResult and toolFailure | Public validated object and text or domain error | Structured success or text error code | Isolated tests and future registrars | No logging or writes | Unknown exceptions yield INTERNAL_ERROR |
| mcp/http.ts reject and failure | Status and safe message or caught error | JSON-RPC error envelope | Boundary, processRequest and router | Stops dispatch | Hides unexpected details and destroys already-started failed responses |
| runtime.ts shutdown and drain | SIGINT or SIGTERM | Shared closing promise | Closes listener, stops worker, then disconnects database | Existing HTTP grace timer closes lingering connections, triggering request abort | Shutdown failures remain sanitized |
| scripts/verify-mcp.mjs issue, connect, list, denied, revoke | Operator-selected loopback port | Timings and pass/failure exit status | npm run test:mcp calls api, Client.connect, client.listTools and logout | Creates two expiring evaluation users. Closes clients and revokes credentials | Stage-only diagnostics and cleanup in finally |

SDK 2025 exchanges use the stateless Streamable HTTP fallback, including request-scoped SSE. Modern requests negotiate via server/discover and validate mirrored headers. No session state authorizes the next exchange. See [the verification record](TESTING.md).

## P6A-002 independent audit · Google Antigravity · 2026-12-24

Verified every Phase 6A call path directly against source (`apps/server/src/app.ts`, `auth/routes.ts`, `auth/store.ts`, `auth/tokens.ts`, `config/env.ts`, `mcp/http.ts`, `mcp/server.ts`, `scripts/verify-mcp.mjs`, `tests/mcp.test.ts`). Confirmed single `evaluationIdentity` lookup per `/mcp` request; `store.evaluation(hash)` executes `6` sequential PostgreSQL round trips (`BEGIN`, `set_config(digest)`, `evaluation_tokens` select, `set_config(owner)`, `users` select, `COMMIT`), explaining the `~1.1–1.4 s` warm latency against Frankfurt RTT (`DEC-071`). Confirmed `headersDistinct` checks, `inflate: false`, credential header stripping before `handler.fetch`, `maxSubscriptions: 0`, and empty production `registry`. No production files modified during `P6A-002`.

## P6B1-001 session · OpenAI Codex · 2026-12-24

- Files created — mcp/tools.ts, schemas.ts and results.ts under apps/server/src, scripts/verify-mcp-commerce.mjs, tests/mcp-client.ts, tests/expected-dishes.ts and tests/mcp-commerce.test.ts.
- Files modified — app.ts and mcp/server.ts, shared commerce/cart contracts, commerce index and cart pricing, verify-mcp.mjs, package.json, MCP and sample tests, [documentation inventory](CHANGELOG.md).
- Functions added and modified — rows below. Moved toolResult and toolFailure, SDK test lifecycle and expectedDishes into reusable modules. No public REST operation removed.
- Previous flow — authenticated empty discovery. Updated flow — one registrar per request, four commerce operations and isolated test registrars.
- Reason — implement the first half of the brief's MCP surface without duplicating safety rules. DEC-072 through DEC-075. [Exact examples](MCP.md#exact-examples).
- Actual verification — 293 tests, both live SDK scripts, Inspector 1.0.9 CLI, REST catalogue and cart, all-field parity and runtime checks passed. See [evidence](TESTING.md).

```mermaid
flowchart TD
    POST[POST /mcp] --> Boundary[mcpEndpoint and processRequest]
    Boundary --> Auth[evaluationIdentity and store.evaluation]
    Auth -->|invalid| Deny[401]
    Auth -->|owner| SDK[createMcpHandler and createMcpServer]
    SDK --> Reg[commerceTools registerTool]
    Reg -->|tools/list| List[Four names and schemas]
    Reg -->|tools/call| Args[Strict input validation]
    Args --> Run[run checks signals and loadProfile]
    Run --> Search[search_restaurants]
    Run --> Menu[get_menu]
    Run --> Edit[add_to_cart]
    Run --> View[view_cart]
    Search --> Query[catalogue discovery]
    Menu --> QueryMenu[catalogue menu]
    Query --> Read[Owner scoped read and eligibility]
    QueryMenu --> Read
    Edit --> Write[edit dispatch and replay]
    View --> Get[getCart]
    Write --> Locked[Owner and profile locks plus cart lock]
    Get --> Locked
    Locked --> Cart[Hydrate and validate cart]
    Cart --> Out[Public projection and toolResult]
    Read --> Out
    Run -->|caught domain or internal error| Fail[toolFailure]
    Out --> Client[SDK response]
    Fail --> Client
```

```mermaid
sequenceDiagram
  participant C as Authenticated client
  participant T as add_to_cart
  participant S as Cart service
  participant D as Restricted PostgreSQL
  C->>T: replace D0618 with D0602, quantity 1, key and version
  T->>S: replaceItem with profile, original ID, fields and key
  S->>D: BEGIN, set owner, lock profile then cart, reload current
  S->>D: Look up owner, operation and key digest
  alt Matching prior request
    D-->>S: Original result before version check
  else Fresh request
    S->>D: Load cart, lines, dish and restaurant
    S->>S: Check version, narrowed rules, merged quantity and priced proposal
    S->>D: Update both lines, increment version once and store replay
  end
  S->>D: Commit on success or roll back on error
  S-->>T: Snapshot or rejection
  T-->>C: Validated cart or isError with safe code
```

Paths are relative to apps/server/src unless specified. The original Phase 6A boundary, authentication, limits, negotiation and disposal rows above still apply.

| File and function | Purpose and inputs | Return | Caller and calls | DB / effects | Failure |
| --- | --- | --- | --- | --- | --- |
| app.ts createApp, mcp/server.ts createMcpServer | Version, context and optional services | App and per-exchange SDK server | Existing processRequest invokes factory and commerceTools registrar | No database access during registration | Test registrar replaces default only when injected |
| mcp/tools.ts commerceTools | Bind catalogue and createCartService | Registrar for four names | createApp and default factory use SDK registerTool with schemas.ts objects | No per-user state held in shared services | SDK rejects unknown tools and invalid argument shapes before service work |
| tools.ts run | Context, SDK signal and business callback | MCP result | All four callbacks check signals around loadProfile, check identity and invoke work | store.profile reads current user, address and profile under owner RLS | Missing or mismatched profile fails closed. Aborted calls stop before dispatch. Caught errors go to toolFailure |
| tools.ts search_restaurants callback, packages/commerce/src/index.ts query and catalogue | Native filters, q for restaurant and dishName for dish | Page with one representative per restaurant | run calls discoverySchema, restrictions, repository.read, eligibility, estimate, price, sortKey and page | One catalogue transaction with owner and city restrictions. Only qualifying dishes reach the per-restaurant minimum and count | Empty page succeeds. Bad ranges, city and unsupported exclusions give domain errors |
| tools.ts get_menu callback | restaurantId plus dish filters | Restaurant and paginated dishes | run calls catalogue menu, same reader and policies, menuResponseSchema | Single restaurant query and projected dish rows, sorted before paging | Missing/inaccessible restaurant fails. Closed menu rows cannot be ordered |
| tools.ts applied and restaurantLabel, results.ts catalogueLabel | Validated profile, request and display fields | Applied safety filters and bounded labels | Both read callbacks reuse discoverySchema and restrictions. cartResult also uses catalogueLabel | No writes or raw description access | Suspect names fall back to ID, cuisine to Unspecified |
| schemas.ts editInput refinement, tools.ts edit | Action, optional key, version and action fields | Cart promise | add_to_cart calls addItem, setItemQuantity, removeItem, replaceItem or clearCart | Existing mutate → prismaCartStore.transact → locked → current → replay. Load item rows, validate updates and commit under owner scope | Inappropriate fields fail before storage. Stale versions, key conflicts, safety failures and write faults cannot partially commit |
| tools.ts view_cart callback and commerce cart/pricing.ts buildCartResponse | Empty input and authenticated profile | Versioned snapshot | getCart calls transact, current, getOrCreateCart, listItems, effectiveCartRestrictions and hydrate | First read may initialize an empty cart. Project current items, estimates, effective diet and exclusions, never increment on read | Missing items remain removable, warnings block preview when applicable |
| tools.ts cartResult, results.ts toolResult | Public data and text summary | structuredContent and text | Both cart callbacks strip private fields. All four handlers parse output schemas before SDK validation | No profile, cart or order writes during formatting | Projection errors map to INTERNAL_ERROR |
| results.ts toolFailure | Unknown exception | isError, code and JSON text, _meta.error | run maps CartError and SearchError through fixed messages and per-code detail schemas | No logging or storage | Omit invalid details. Unknown failures get no diagnostics |
| scripts/verify-mcp.mjs list and scripts/verify-mcp-commerce.mjs verifyCommerce | Port, live clients and local fixtures | Timings and exit status | test:mcp:commerce reuses issue, connect, list, timed, revoke and denied. tests/expected-dishes.ts expectedDishes computes independent matches | Two synthetic identities, carts and replay records. No orders | Only stage reported. Finally closes clients and retries outstanding revocations |

## P6B1-002 independent audit · Google Antigravity · 2026-12-24

Re-verified every Phase 6B-1 execution path against source (`apps/server/src/app.ts`, `mcp/{server,tools,schemas,results}.ts`, `packages/shared/src/{commerce,cart}.ts`, `packages/commerce/src/{index,cart/pricing,cart/validation,cart/repository}.ts`, `scripts/{verify-mcp,verify-mcp-commerce}.mjs`, `tests/{expected-dishes,mcp-client,mcp,mcp-commerce,sample-intent}.test.ts`). Confirmed `tools.ts` `run()` executes `context.loadProfile()` (`4` RTTs) prior to `cart.*` which reloads `current()` inside `locked()` (`1` then `2`), and `repository.ts` `getOrCreateCart()` re-acquires lock `2` and rechecks `cart.findUnique` (`2` extra RTTs on empty cart). Recorded as Phase 6D targets (`K30`, `DEC-076`). Confirmed `catalogueLabel` drops `0` restaurants, cuisines or dishes on the real dataset. No production files modified during `P6B1-002`.

## Checkout adapter flow

### P6B2A-001 session · OpenAI Codex · 2026-12-24

- Files created — apps/server/src/mcp/checkout.ts, scripts/verify-mcp-checkout.mjs and tests/mcp-checkout.test.ts.
- Files modified — app.ts, mcp/server.ts, tools.ts, schemas.ts and results.ts under apps/server/src, scripts/verify-mcp.mjs, package.json, tests/mcp.test.ts and the [document inventory](CHANGELOG.md).
- Functions added and modified — see below. No service, REST route, library, schema migration or worker change.
- Previous execution flow — four authenticated commerce adapters. Updated flow — same discovery, menu and cart paths plus two direct checkout service calls. Test registrars still replace production registration.
- Reason — M3 confirmation and M5 safety through existing checkout. DEC-077 through DEC-080. [Inputs and outcomes](MCP.md#checkout-over-mcp).
- Actual verification — SDK auto and legacy discovery, fixture and live scenarios, REST rollback, isolated Inspector CLI, hosted checksums, catalogue and runtime regression. See [evidence](TESTING.md#phase-6b-2a--p6b2a-001--openai-codex--2026-12-24).

```mermaid
flowchart TD
  POST[Express /mcp] --> Auth[Host, Origin, limits and evaluationIdentity]
  Auth -->|denied| Stop[HTTP failure before dispatch]
  Auth -->|verified| SDK[Request-local SDK and six registered tools]
  SDK --> Input{Strict arguments}
  Input -->|invalid| Reject[SDK validation error]
  Input -->|checkout| Guard[Check HTTP and SDK signals]
  Guard --> Lock[Set owner, lock profile then cart]
  Lock -->|preview| Snap[Load current snapshot and safety]
  Snap --> Issue[Invalidate previous pending preview and store digest]
  Lock -->|place| Replay{Matching key and fingerprint}
  Replay -->|yes| Receipt[Frozen PLACED receipt]
  Replay -->|miss| Resolve[Check owner, expiry, snapshot, amount and proof]
  Resolve --> Buy[Consume once, persist order, schedule, lines and PLACED event]
  Buy --> Reset[Delete bought lines, reset cart, increment version and save optional replay]
  Reset --> Receipt
  Issue --> Output[Commit, project public fields, validate and respond]
  Receipt --> Output
  Lock -. transaction error .-> Failure[Rollback, fixed code, JSON text and metadata]
```

Paths below are relative to apps/server/src. Commerce paths start at packages/commerce/src. [Existing transaction detail](#p5b--2026-12-24--codex) also applies.

| File and function | Purpose and inputs | Returns | Caller and calls | Storage and side effects | Errors |
| --- | --- | --- | --- | --- | --- |
| app.ts createApp and mcp/http.ts processRequest | Config, services and request | Express app and response | startServer → createApp → mcpEndpoint → evaluationIdentity → store.evaluation | Lookup digest, expiry, revocation and active owner under transaction-local RLS. Strip bearer and cookies from SDK request | Deny before tool dispatch. Deadline and close abort HTTP signal |
| mcp/server.ts createMcpServer and tools.ts commerceTools | Version, authenticated context and optional services | Request-local registry | Handler factory invokes registrar, which composes checkoutTools | Same checkout instance as orderRoutes. No internal HTTP or direct Prisma calls | Unknown tool is an SDK error |
| mcp/checkout.ts checkoutTools and invoke | SDK, context, parsed arguments, SDK signal and work | Tool result | registerTool uses schemas.ts previewInput and placeInput. invoke calls preview or place | Both abort signals checked immediately before starting service. No preliminary profile transaction | SDK rejects missing or forged arguments. CANCELLED before work. Later disconnect leaves outcome uncertain |
| preview_order callback and commerce checkout/service.ts preview | Verified user and optional expectedVersion | Expiring preview | Map to expectedCartVersion → locked → snapshot → invalidate old previews → secret → display | Set local owner, take locks 1 and 2, save digest and binding. No purchase, cart change or consent | Version mismatch, empty or unsafe cart, incomplete delivery or save failure rolls back |
| Commerce checkout/preview.ts snapshot | Transaction, identity, policy, optional expected version and prior preview | Current state and binding | preview and resolve → current, makeTxAdapter, effectiveCartRestrictions, buildCartResponse, assertProposedCart | Read owner, profile, address, scoped cart, sorted rows, restaurant and dishes. Recalculate fees, prices, budget, eligibility and ETA. Compare revisions and restrictions | Reject changes before consumption, including price or unsafe menu |
| place_order callback and commerce checkout/transaction.ts replay | Identity, private confirmation and separate optional key | Original or newly committed receipt | place → confirmation → locked → replay → resolve on miss | Owner and operation scoped key hash with confirmation digest fingerprint. Parse stored success before any newer cart access | Expired or mismatched key conflicts. Missing key still requires single consumption |
| Commerce checkout/service.ts resolve, place and purchase | Owned digest and validated live state | Frozen PLACED receipt | Resolve pending preview and deadline before and after snapshot. Check amount and proof, conditional updateMany → purchase → deleteAllItems → updateCart → optional replay insert | One transaction consumes preview, stores frozen address and prices, schedule, lines and first event, checks deleted count, resets restrictions and advances version | Foreign equals unknown. Reject spent, expired, replaced, changed or unapproved. Any transaction exception rolls back all writes |
| mcp/checkout.ts summary and callbacks | Parsed preview or receipt | Validated structuredContent and text | catalogueLabel, previewOutput or placeOutput, results.ts toolResult | Allowlisted summary, no raw descriptions or private address. Only structured preview carries confirmation | Post-commit response failure cannot undo a purchase |
| mcp/results.ts toolFailure | Unknown caught error | isError, code, JSON text and _meta.error | invoke catches domain and unexpected failures | No DB or logs. Existing detail schemas only | Unknown failures yield INTERNAL_ERROR. No error structuredContent |
| scripts/verify-mcp.mjs issue, list, timed and scripts/verify-mcp-checkout.mjs verifyCheckout, call, history, reject | Loopback port and common live helpers | Samples, stage and process exit | test:mcp:checkout → issue → connect → list → SDK calls. REST history and tracking observe results | Two synthetic users, one successful purchase. revoke and denied on success, common finally closes clients and attempts remaining revocations | Mismatch stops the run. No private results printed |

### P6B2A-002 independent audit · Google Antigravity · 2026-12-25

- Files modified — `apps/server/src/mcp/tools.ts` (`cartResult` empty-cart / unavailable ETA / null subtotal wording only), `tests/mcp-commerce.test.ts` (added 1 regression test: `314` → `315`), and Phase 6B-2A docs listed in [CHANGELOG.md](CHANGELOG.md).
- Functions reviewed — `apps/server/src/mcp/checkout.ts` (`checkoutTools`, `invoke`, `summary`), `apps/server/src/mcp/{tools,schemas,results,server,http}.ts`, `apps/server/src/app.ts`, `packages/commerce/src/checkout/{service,preview,transaction}.ts`, `packages/shared/src/checkout.ts`, `scripts/verify-mcp{,-commerce,-checkout}.mjs`, `tests/mcp{,-commerce,-checkout}.test.ts`.
- Flow change — `tools.ts` `cartResult()` now formats `etaMinutes === null` as `"Cart is empty"` when `itemCount === 0` and `"ETA unavailable"` when `itemCount > 0`, and formats `item.subtotal === null` as `"price unavailable"`, keeping `structuredContent.etaMinutes` and `item.subtotal` as `null` (`DEC-081`). Checkout, locking, confirmation, replay, high-value refusal and lifecycle handoff paths are unchanged.
- Actual verification — `npm.cmd run verify` (`315/315` tests across 12 files, builds, lint, format, typecheck, docs), `db:migrate:status`, `db:verify`, `test:runtime`, live `46168` (`test:mcp`, `test:mcp:commerce`, `test:mcp:checkout`, `verify-commerce.ps1`, `verify-cart.ps1`, Inspector v2.20.0 CLI `--strict` + `view_cart`), read-only hosted audit (`7/7` checksums, `21/21` tokens revoked, `1` synthetic INR `272` order). Owner separately verified `46167` SDK scripts and Inspector v2.20.0 browser UI (Scenarios A–J). See [TESTING.md](TESTING.md#phase-6b-2a--p6b2a-002--google-antigravity--2026-12-25).

## Lifecycle adapter flow

### P6B2B-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `apps/server/src/mcp/lifecycle.ts`, `scripts/verify-mcp-lifecycle.mjs`, `tests/mcp-lifecycle.test.ts`.
- Files modified — `apps/server/src/app.ts`, `apps/server/src/mcp/{tools,schemas,results}.ts`, `scripts/verify-mcp.mjs`, `tests/mcp.test.ts`, `package.json`, and the [document inventory](CHANGELOG.md).
- Functions added/modified — `lifecycleTools`, `invoke`, `track_order` callback, `cancel_order` callback, `trackInput`, `cancelInput`, `trackOutput`, `cancelOutput`, `safeCancelReason`, `toolFailure` lifecycle message entries, `createApp` shared `lifecycle` default, `commerceTools` composition, `verifyLifecycle`.
- Previous flow — six production MCP tools. Updated flow — all **eight** required tools sharing `@twiggy/commerce` directly with zero migrations, zero new dependencies, and zero duplicate business logic.
- Decisions — `DEC-082` through `DEC-085`.

#### 1. Endpoint-to-service execution (8 tools)

```mermaid
flowchart TD
  POST[Express /mcp] --> Auth[Host, Origin, limits and evaluationIdentity]
  Auth -->|401/403| Deny[Reject before SDK]
  Auth -->|verified| SDK[Request-local McpServer with 8 tools]
  SDK --> Disc[search_restaurants / get_menu]
  SDK --> Cart[add_to_cart / view_cart]
  SDK --> Chk[preview_order / place_order]
  SDK --> Life[track_order / cancel_order]
  Disc --> CatSvc[catalogue()]
  Cart --> CartSvc[createCartService()]
  Chk --> ChkSvc[checkout()]
  Life --> LifeSvc[createOrderLifecycleService()]
```

#### 2. Order tracking flow (`track_order`)

```mermaid
flowchart TD
  Call[track_order with orderId] --> Val{Strict UUID schema}
  Val -->|invalid| SdkErr[SDK validation error]
  Val -->|valid| Sig{HTTP or SDK aborted?}
  Sig -->|yes| Stop[CANCELLED before dispatch]
  Sig -->|no| Lock[locked owner + advisory locks 1,2 in RepeatableRead]
  Lock --> Find[Find order by id and owner with items + events]
  Find -->|missing/foreign| NotFound[404 ORDER_NOT_FOUND]
  Find -->|found| Proj[Omit delivery.label, nextStatus, nextTransitionAt, unset nulls]
  Proj --> Label[catalogueLabel names + factual headline + UTC ISO Z + warnings]
  Label --> Out[structuredContent + text summary]
```

#### 3. Cancellation versus simulator race (`cancel_order`)

```mermaid
sequenceDiagram
  participant User as MCP cancel_order
  participant Svc as lifecycle.cancelOrder
  participant DB as PostgreSQL (orders + order_events)
  participant Sim as advance_due_orders worker
  User->>Svc: orderId, reason?, idempotencyKey?
  Svc->>DB: SET LOCAL twiggy.owner + locks 1,2 + replay lookup
  alt Replay hit (same key & fingerprint)
    DB-->>User: Return frozen CANCELLED snapshot
  else Replay miss
    Svc->>DB: SELECT status FROM orders WHERE id & owner
    par Concurrent simulator tick
      Sim->>DB: FOR UPDATE SKIP LOCKED (no owner advisory lock)
      Sim->>DB: Step PLACED -> ACCEPTED (seq=2)
    and Conditional cancel attempt 1
      Svc->>DB: UPDATE orders SET CANCELLED WHERE status='PLACED'
    end
    alt PLACED won
      Svc->>DB: INSERT order_events seq=2 + optional replay
      DB-->>User: CANCELLED (previousStatus=PLACED)
    else ACCEPTED won
      Svc->>DB: Retry loop once: SELECT status='ACCEPTED'
      Svc->>DB: UPDATE orders SET CANCELLED WHERE status='ACCEPTED'
      Svc->>DB: INSERT order_events seq=3 + optional replay
      DB-->>User: CANCELLED (previousStatus=ACCEPTED)
    else PREPARING/DELIVERED/CANCELLED won
      DB-->>User: 409 ORDER_NOT_CANCELLABLE / ALREADY_DELIVERED / ALREADY_CANCELLED
    end
  end
```

#### 4. Complete eight-tool purchasing journey

```mermaid
flowchart LR
  S[1. search_restaurants] --> M[2. get_menu]
  M --> A[3. add_to_cart]
  A --> V[4. view_cart]
  V --> P[5. preview_order]
  P -->|explicit user consent| O[6. place_order]
  O -->|public orderId| T[7. track_order]
  T -->|eligible & explicit cancel| C[8. cancel_order]
  T -->|automatic simulator| D[DELIVERED]
```

| File and function | Purpose and inputs | Returns | Caller and calls | Storage and side effects | Errors |
| --- | --- | --- | --- | --- | --- |
| `app.ts` `createApp` | Default `lifecycle = createOrderLifecycleService()` | Express app | Passes same instance to `commerceTools` and `orderRoutes` | None at construction | None |
| `mcp/lifecycle.ts` `lifecycleTools`, `invoke` | Register `track_order` and `cancel_order`; guard abort signals | MCP tool result | `commerceTools` → `lifecycleTools` → `lifecycle.trackOrder`/`cancelOrder` | Skips `loadProfile()`; owner locks inside service | `CANCELLED` if aborted; errors routed to `toolFailure` |
| `mcp/schemas.ts` `trackInput`, `cancelInput`, `trackOutput`, `cancelOutput` | Strict UUID, reason (no `<32` or `127`), optional `idempotencyKey` | Validated shapes | Registered via `registerTool` | None | SDK rejects invalid/forged args before dispatch |
| `mcp/lifecycle.ts` `track_order` | `orderId` | Projected tracking with `timeline`, UTC `timestamps`, `warnings` | Calls `lifecycle.trackOrder(context.user, orderId)` | Read-only `RepeatableRead` under owner RLS | `INVALID_ORDER_ID`, `ORDER_NOT_FOUND` (foreign == unknown) |
| `mcp/lifecycle.ts` `cancel_order` | `orderId`, `reason?`, `idempotencyKey?` | `CANCELLED` summary with `previousStatus`, `simulated: true` | Calls `lifecycle.cancelOrder(context.user, orderId, body, key)` | Atomic `UPDATE` + `order_events` + optional `replay("cancel")` | `ORDER_ALREADY_CANCELLED`, `ORDER_ALREADY_DELIVERED`, `ORDER_NOT_CANCELLABLE`, `IDEMPOTENCY_CONFLICT`, `ORDER_STATE_CHANGED` |
| `mcp/results.ts` `toolFailure` | Caught domain/unexpected error | `isError: true`, text JSON + `_meta.error` | `invoke` catch block | None | Fixed messages for 8 lifecycle codes; unknown → `INTERNAL_ERROR` |
| `scripts/verify-mcp-lifecycle.mjs` `verifyLifecycle` | Port `46170`, `SIMULATOR_ENABLED=true` | Timing samples & exit code | `verify-mcp.mjs --lifecycle` | `2` synthetic orders (`1` `DELIVERED`, `1` `CANCELLED`), revokes `2` tokens | Throws stage name without secrets |

## High-value browser approval flow

### P6B2C-001 session · Google Antigravity (Gemini Helium, Extra High) · 2026-12-25

- Files created — `apps/web/src/app/(account)/approve/page.tsx`, `tests/high-value-approval.test.ts`.
- Files modified — `packages/shared/src/checkout.ts`, `packages/commerce/src/checkout/service.ts`, `apps/server/src/orders.ts`, `apps/server/src/mcp/{results,checkout}.ts`, `apps/web/src/app/(account)/profile/page.tsx`, `tests/checkout-fixture.ts`, and docs listed in [CHANGELOG.md](CHANGELOG.md).
- Decisions — `DEC-086`, `DEC-087`. Zero new dependencies, zero schema edits, zero migrations.

```mermaid
flowchart TD
  Preview[High-value preview > INR 2000] --> MCP[MCP place_order returns HIGH_VALUE_APPROVAL_REQUIRED]
  Preview --> Browser[Registered user opens /approve - zero URL params]
  Browser --> Load[GET /api/orders/approvals/pending cookie + no-store]
  Load -->|401| SignIn[Link to /login]
  Load -->|none/expired/invalidated| Notice[Safe status panel, zero mutation]
  Load -->|pending/challenged| Show[Display items, fee, total, safe city/label, IST expiry]
  Show -->|Reject POST| Reject[POST /api/orders/approvals/reject]
  Reject --> Invalidate[Set invalidated=now, cart unchanged]
  Show -->|Approve POST + email/password| Reauth[Fresh Supabase login, verify subject, logout temp session]
  Reauth -->|mismatch or fail| Deny[403/409, approval not recorded]
  Reauth -->|match| Tx[locked owner 1,2 + full snapshot() + atomic updateMany approved=now]
  Tx --> Approved[APPROVED state persisted on refresh]
  Approved --> Place[Registered session calls POST /api/orders with confirmationId]
  Place --> Done[PLACED order, cart cleared, approval single-use consumed]
```

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/web/src/app/(account)/approve/page.tsx` `ApprovePage` | Clean `/approve` browser UI | Responsive accessible page | Calls `pending`/`approve`/`reject` with `credentials: "include"`; never approves on load or `GET` | Handles 401, 403, 409, 429, network errors |
| `apps/server/src/orders.ts` `GET /approvals/pending` | Registered cookie, optional `WEB_ORIGIN` | Safe summary or `NONE`/`EXPIRED`/`INVALIDATED` | Read-only under owner locks; omits `confirmationId`, `challengeId`, `address.text`/coords | `401`, `403` (bearer/origin) |
| `apps/server/src/orders.ts` `POST /approvals/approve` | `{ previewId, amount, email, password }` | `APPROVED` summary | Shared `10/min` rate limit, CSRF `WEB_ORIGIN`, fresh Supabase login/verify/logout, calls `approvePending` | `400`, `401`, `403`, `409`, `429` |
| `apps/server/src/orders.ts` `POST /approvals/reject` | `{ previewId }` | `REJECTED` | Shared `10/min` rate limit, CSRF `WEB_ORIGIN`, calls `rejectPending` | `400`, `401`, `403`, `404`, `409`, `429` |
| `packages/commerce/src/checkout/service.ts` `pendingApproval`, `approvePending`, `rejectPending` | Identity + proof (`browserApprovalProofInput`) + verified `subject` | Typed discriminated/response schemas | Full `snapshot()` revalidation, conditional `updateMany` inside `locked()`; cart untouched on approve/reject | `INVALID_CONFIRMATION`, `INVALID_APPROVAL`, `INVALID_APPROVAL_STATE`, `PREVIEW_INVALIDATED`, `CONFIRMATION_ALREADY_USED`, expiry |

### P6B2C-002 finalization · Google Antigravity (Gemini Helium, High) · 2026-12-25

- `apps/web/src/app/(account)/approve/page.tsx`: removed three duplicate `" IST"` suffixes and raw `({state.expiresAt})` UTC text (`DEC-088`).
- `packages/shared/src/location.ts` (new, re-exported by `packages/shared/src/index.ts`): single source of truth for `cityCentres` (reused by `apps/server/src/auth/tokens.ts`), `DEFAULT_CITY_SERVICE_RADIUS_KM = 50`, `isValidCoordinates`, `haversineDistanceKm`, `isServiceableCityLocation`.
- `packages/commerce/src/policy.ts`: reuses `haversineDistanceKm`, adds `readServiceRadiusKm()` (`MAX_SERVICE_RADIUS_KM` bounds `1..200`).
- `packages/commerce/src/index.ts` `catalogue()`, `cart/validation.ts` `hasServiceableDeliveryLocation` / `validateProfileForCartMutation` / `checkDishSafety`, `cart/pricing.ts` `calculateDeliveryForCart` / `buildCartResponse`, `apps/server/src/auth/routes.ts` `PATCH /api/profile`, and `apps/server/src/mcp/results.ts`: enforce `422 DELIVERY_LOCATION_UNSERVICEABLE` while keeping address recovery and stale cart `remove`/`clear` working (`DEC-089`).
- Documented Phase 7A server-side registered-user MCP delegation proposal (`DEC-090`). Zero DB migrations or new dependencies.

## Phase 7A · Gemini AI agent & MCP delegation flow

### P7A-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `packages/shared/src/agent.ts`, `packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql`, `apps/server/src/auth/delegation.ts`, `apps/server/src/agent/{config,guardrails,mcp-client,prompt,service,routes}.ts`, `scripts/verify-agent.mjs`, `tests/agent.test.ts`, `docs/AI_AGENT.md`.
- Files modified — `apps/server/package.json`, `package-lock.json`, `packages/database/prisma/schema.prisma`, `packages/shared/src/index.ts`, `apps/server/src/{app,index,runtime,auth/routes,mcp/http}.ts`, `.env.example`, `scripts/check-docs.mjs`, and docs listed in [CHANGELOG.md](CHANGELOG.md).
- Decisions — `DEC-091`–`DEC-094` (implementing `DEC-090`). Migration prepared locally only (NOT deployed).

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/server/src/auth/delegation.ts` `delegationStore.{issue,resolve,revoke,revokeAllForUser}` | Registered `Identity`, audience `'mcp:twiggy'`, scope `['mcp:tools']`, TTL `30–600s` | Frozen opaque `tg_del_` token or resolved registered identity | Stores SHA-256 digest only under RLS (`twiggy.owner`, `twiggy.delegation_digest`) | `DELEGATION_FORBIDDEN`, `INVALID_DELEGATION_AUDIENCE`, `INVALID_DELEGATION_SCOPE`, `INVALID_DELEGATION_TTL`, `UNAUTHORIZED` |
| `apps/server/src/auth/routes.ts` `mcpPrincipal`, `delegationIdentity` | Express `Request` with `Authorization: Bearer` | Frozen `Identity` (`evaluation` or `registered`) or `null` | Rejects raw JWTs, cookies, query params | Returns `null` → HTTP `401` |
| `apps/server/src/agent/config.ts` `loadRootEnvFallback`, `readAgentConfig` | Env map + server port | Frozen `AgentConfig` (`GEMINI_MODEL` default `gemini-3.1-flash-lite`) | Reads root `.env` without overriding shell/local values | Zod validation errors |
| `apps/server/src/agent/guardrails.ts` `checkToolAuthorization`, `sanitizeToolOutputForModel`, `sanitizeJsonSchemaForGemini`, `redactSensitiveText` | Tool name / tool output / JSON Schema 2020-12 / text | Block decision / redacted copy / Gemini-portable schema | Pure deterministic functions | None |
| `apps/server/src/agent/mcp-client.ts` `connectTwiggyMcpClient` | Endpoint URL, server-held bearer, timeout, abort signal | `TwiggyMcpClient` (`protocolVersion`, 8 validated tools, `callTool`, `close`) | Streamable HTTP `/mcp` via `@modelcontextprotocol/client@2.6.0`; safe close | `McpClientError` (`MCP_MISSING_TOOL`, `MCP_DUPLICATE_TOOL`, `MCP_INVALID_SCHEMA`, `MCP_CONNECT_FAILED`, `MCP_TIMEOUT_OR_CANCELLED`) |
| `apps/server/src/agent/service.ts` `createAgentService` | `AgentConfig` + optional test doubles | `AgentService.chat()` returning `AgentChatResponse` | Issues/revokes `tg_del_` for registered users; connects MCP; runs AI SDK v7 `generateText`; blocks `place_order`/`cancel_order` | `AgentServiceError` (`AGENT_NOT_CONFIGURED`, `DELEGATION_MIGRATION_REQUIRED`, `DELEGATION_UNAVAILABLE`, `AI_PROVIDER_ERROR`, `AGENT_TIMEOUT`, `CANCELLED`) |
| `apps/server/src/agent/routes.ts` `agentRoutes` | `POST /api/agent/chat` | `200 AgentChatResponse` | `authenticate(services, true)`, exact `WEB_ORIGIN` CSRF, `30/min` rate limit, `no-store`, abort propagation | `400`, `401`, `403`, `409`, `429`, `500`, `502`, `503`, `504` |

### P7A-002 migration deployment & hardening · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Hardened `packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql` and deployed to hosted Supabase with owner authorization (`8/8` matching LF checksums).
- Expanded `packages/database/src/client.ts` (`=12` RLS tables) and `scripts/verify-runtime.mjs` (full `mcp_delegations` isolation, CHECK, grant, revocation, and pooled reset assertions).
- Enabled unconditional best-effort `revokeAllForUser()` on registered logout in `apps/server/src/auth/routes.ts`.

## Phases 7B / 7C · Multi-turn conversations, confirmation state machine & SSE streaming

### P7B-001 / P7C-001 → P7B-003 / P7C-003 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql`, `apps/server/src/agent/{conversations,authorization}.ts`, `scripts/verify-agent-phase7bc.mjs`, `tests/agent-phase7bc.test.ts`, `docs/CONVERSATIONS_STREAMING.md`.
- Files modified — `packages/shared/src/agent.ts`, `packages/database/prisma/schema.prisma`, `apps/server/src/agent/{service,routes,guardrails,prompt}.ts`, `tests/agent.test.ts`, `scripts/check-docs.mjs`, and docs listed in [CHANGELOG.md](CHANGELOG.md).
- Decisions — `DEC-095`–`DEC-098`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/server/src/agent/conversations.ts` `createHybridConversationStore`, `ConfirmationVault` | Owner `Identity`, `conversationId`, message/context | `StoredConversation`, `AgentConversationSummary[]`, raw `confirmationId` (vault only) | Postgres RLS when deployed; owner-isolated `memory_fallback` on `P2021`; vault in memory with expiry | `CONVERSATION_NOT_FOUND` |
| `apps/server/src/agent/authorization.ts` `classifyCheckoutConfirmation`, `classifyCancellationConfirmation`, `withConversationLock`, `checkoutIdempotencyKey`, `cancelIdempotencyKey`, `extractRecommendationsFromToolResult`, `buildCompactContextNote` | Raw user message, conversation mutex key, MCP results, context | Intent (`affirmative`/`negative`/`none`), deterministic `chk-`/`cnl-` keys, ranked recs, compact context | Pure helpers + in-process mutex map | None |
| `apps/server/src/agent/service.ts` `createAgentService.{chat,chatStream,createConversation,listConversations,getConversation,deleteConversation}` | `AgentTurnInput` + optional `StreamEmitter` | `AgentChatResponse` + typed `AgentStreamEvent` stream | Deterministic preview/cancel/place/abort orchestration, `streamText`/`generateText`, revokes `tg_del_` in `finally` | `AgentServiceError` (`400`–`504`) |
| `apps/server/src/agent/routes.ts` `agentRoutes` | Conversation CRUD + `POST /api/agent/chat` + `POST /api/agent/chat/stream` (SSE) | JSON or `text/event-stream` | `authenticate(services, true)`, `WEB_ORIGIN` CSRF, `60/min` limit, `no-store`, `X-Accel-Buffering: no`, abort propagation | `400`, `401`, `403`, `404`, `409`, `429`, `500`, `502`, `503`, `504` |

## Phase 8A · Core Chat Web Interface (`/chat`)

### P8A-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `apps/web/src/app/chat/page.tsx`, `apps/web/src/lib/{markdown-parser,agent-stream,agent-api}.ts`, `apps/web/src/components/safe-markdown.tsx`, `apps/web/src/components/chat/{chat-workspace,conversation-sidebar,recommendation-cards,cart-panel,tool-status-pill}.tsx`, `tests/web-phase8a.test.ts`.
- Files modified — `ARCHITECTURE.md`, `apps/web/src/app/{globals.css,page.tsx}`, `docs/{HANDOFF,PROGRESS,CHANGELOG,DECISION,FLOW,TESTING}.md`.
- Decisions — `DEC-105`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/web/src/lib/markdown-parser.ts` `parseSafeMarkdown`, `sanitizeMarkdownUrl` | Untrusted assistant Markdown string | Safe AST blocks/inlines; `http(s):` or `/...` URLs only | Pure (zero DOM / HTML injection) | Unsafe URLs downgraded to plain text |
| `apps/web/src/components/safe-markdown.tsx` `SafeMarkdown` | `content` string | React element tree (no `dangerouslySetInnerHTML`) | Pure UI | None |
| `apps/web/src/lib/agent-stream.ts` `consumeSseBuffer`, `reduceAgentStreamEvent`, `normalizeCartSnapshot`, `formatRank` | Rolling SSE text buffer, `AgentStreamEvent`, REST/MCP cart payload | Typed events, immutable `StreamTurnState`, normalized `CartSnapshot`, 2-digit rank | Pure state helpers | Counts malformed/unknown frames safely |
| `apps/web/src/lib/agent-api.ts` `listConversations`, `createConversation`, `getConversation`, `deleteConversation`, `fetchCart`, `streamChat` | Session cookies (`credentials: "include"`), message, `AbortSignal`, `onEvent` | Parsed DTOs or streamed events | Calls Express `/api/agent/*` & `/api/cart`; single session refresh on `401`; **never** auto-retries mutations or streams | `AccountError` / visible stream error |
| `apps/web/src/components/chat/chat-workspace.tsx` `ChatWorkspace` | Authenticated registered browser session | Responsive 3-pane chat workspace + mobile drawers | Hydrates profile/list/cart, streams SSE incrementally, resets safely on delete/disconnect | Redirects `401` → `/login`; recovery banner on SSE interruption |

## Phase 8B · Checkout Confirmation UX, `/approve` Handoff & Playwright E2E

### P8B-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `apps/web/src/components/chat/checkout-preview-card.tsx`, `playwright.config.ts`, `tests/e2e/chat-phase8b.spec.ts`.
- Files modified — `package.json`, `package-lock.json`, `.gitignore`, `eslint.config.mjs`, `apps/web/src/lib/agent-stream.ts`, `apps/web/src/components/chat/{cart-panel,chat-workspace}.tsx`, `apps/web/src/app/(account)/approve/page.tsx`, `tests/web-phase8a.test.ts`, `docs/{HANDOFF,PROGRESS,CHANGELOG,DECISION,FLOW,TESTING}.md`.
- Decisions — `DEC-106`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/web/src/components/chat/checkout-preview-card.tsx` `CheckoutPreviewCard`, `CancellationConfirmCard` | Public `pendingCheckout`/`pendingCancellation` (no digest/raw ID), action callbacks | High-contrast preview/cancel confirmation UI with `formatCustomerTime()` IST expiry | Calls `sendMessage()` through normal SSE stream; high-value `> INR 2,000` directs user to `/approve` | Disabled while streaming |
| `tests/e2e/chat-phase8b.spec.ts` | Intercepted `/api/**` routes against local Next.js build | 4 Playwright G1 acceptance tests | Zero live Gemini calls, zero DB writes, zero live orders | Fails on overflow, auto-replay, raw UTC ISO, or leaked confirm button |

## Phase 9A · Live Order-Tracking SSE & Reconnection

### P9A-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `apps/web/src/lib/order-stream.ts`, `apps/web/src/components/chat/orders-drawer.tsx`, `tests/order-stream.test.ts`.
- Files modified — `packages/shared/src/lifecycle.ts`, `apps/server/src/orders.ts`, `apps/web/src/components/chat/{conversation-sidebar,chat-workspace}.tsx`, `tests/e2e/chat-phase8b.spec.ts`, `docs/{HANDOFF,PROGRESS,CHANGELOG,DECISION,FLOW,TESTING}.md`.
- Decisions — `DEC-107`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/server/src/orders.ts` `GET /api/orders/:orderId/stream` | Authenticated `user`, `orderId`, optional `Last-Event-ID` header/query | `text/event-stream` (`snapshot`, `status_update`, `heartbeat`, `terminal`, `error`) | Reuses `lifecycle.trackOrder()` (`RepeatableRead`); clears intervals on close/terminal | `400` invalid ID/cursor, `401`, `404 ORDER_NOT_FOUND` before stream opens |
| `apps/web/src/lib/order-stream.ts` `consumeOrderSseBuffer`, `reduceOrderStreamEvent`, `mergeOrderTimeline` | Rolling SSE chunk buffer, `OrderStreamEvent` | Deduplicated `OrderStreamState` sorted by `sequence` | Pure helpers; ignores backwards updates from terminal states | Counts invalid frames safely |
| `apps/web/src/components/chat/orders-drawer.tsx` `OrdersDrawer` | Authenticated browser session | Live order tracker modal with step progression & `IST` timeline | Fetches `GET /api/orders` & streams `/stream` with bounded `Last-Event-ID` reconnect | Visible paused/error alert after max retries |

## Phase 9B · Preference Memory, History & Reset

### P9B-001 session · Google Antigravity (Gemini Helium, High) · 2026-12-25

- Files created — `packages/shared/src/preferences.ts`, `packages/commerce/src/preferences/index.ts`, `apps/server/src/preferences.ts`, `apps/web/src/components/profile/preference-memory-section.tsx`, `tests/preference-memory.test.ts`.
- Files modified — `packages/shared/src/index.ts`, `packages/commerce/src/index.ts`, `apps/server/src/app.ts`, `apps/server/src/agent/{prompt,service}.ts`, `apps/web/src/app/(account)/profile/page.tsx`, `tests/e2e/chat-phase8b.spec.ts`, `docs/{HANDOFF,PROGRESS,CHANGELOG,DECISION,FLOW,TESTING}.md`.
- Decisions — `DEC-108`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `packages/commerce/src/preferences/index.ts` `derivePreferenceMemory`, `applyPreferenceTieBreaker`, `formatPreferenceMemoryHint`, `createPreferenceMemoryService` | Owner `Identity`, non-cancelled `orders` after `lastResetAt` | `PreferenceMemoryResponse` / `PreferenceMemoryResetResponse` / soft prompt hint | `RepeatableRead` owner-scoped reads (`orders`, `restaurants`, `dishes`); reset appends immutable marker in `idempotency_records` (`operation = "preferences.memory_reset"`); zero mutations to `orders` or `user_profiles` | Safe empty memory when zero eligible orders |
| `apps/server/src/preferences.ts` `GET /api/preferences/memory`, `DELETE /api/preferences/memory`, `POST /api/preferences/reset` | Authenticated cookie/bearer owner, empty reset body | Validated Zod JSON (`no-store`) | Enforces owner RLS + CSRF origin checks + strict empty body | `400`, `401`, `403 ORIGIN`, `503 PREFERENCES_UNAVAILABLE` |
| `apps/server/src/agent/service.ts` soft hint injection | Optional `preferences.get(user)` (`2000ms` fail-open timeout) | Fenced `[Optional soft taste hints — NEVER override ...]` line only when `hasMemory` | Never blocks ordering on error; Rule `1c` enforces hard-constraint precedence | Swallows lookup errors cleanly |
| `apps/web/src/components/profile/preference-memory-section.tsx` `PreferenceMemorySection` | Authenticated `/profile` view | Editorial Taste & Preference Memory card + inline reset confirmation dialog | Calls `GET /api/preferences/memory` & `POST /api/preferences/reset` without touching profile edit form | Redirects `401` → `/login`; inline error alert |

## Post-Phase 10 · Discovery & Profile Location Invariants

### Invariant hardening session · Google Antigravity (Gemini Helium, High) · 2026-12-26

- Files created — `tests/invariants.test.ts`.
- Files modified — `packages/shared/src/commerce.ts`, `packages/commerce/src/index.ts`, `apps/server/src/mcp/tools.ts`, `apps/server/src/auth/{store,routes}.ts`, `apps/server/src/{cart,commerce}.ts`, `apps/server/src/agent/prompt.ts`, `docs/{DECISION,FLOW,TESTING,CHANGELOG,HANDOFF}.md`, `README.md`.
- Decisions — `DEC-110`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `packages/commerce/src/index.ts` `catalogue` (`search`) | Authenticated `profile`, `resource`, `input`, optional `id` | Paginated results; `discovery` adds aggregate-only `filterDiagnostics` when `items` is empty | Owner-scoped RLS city read; zero-result `discovery` runs one aggregate diagnostic read (no restricted dish details leaked) | `422 PROFILE_REQUIRED`, `LOCATION_UNAVAILABLE`, `DELIVERY_LOCATION_UNSERVICEABLE` |
| `apps/server/src/auth/store.ts` `store.profile` | `Identity`, optional `ProfileUpdate` | Saved `Profile`, `"city"`, `"unserviceable"`, or `null` | Under `pg_advisory_xact_lock`, validates serviceability inside tx, rejects non-simulated city mismatch, and atomically syncs `address = location(fields.city)` when `evaluation`, missing address, or `simulated` | `"city"` → `400 CITY`; `"unserviceable"` → `422 DELIVERY_LOCATION_UNSERVICEABLE` |

### `LOCATION_UNAVAILABLE` root-cause fix · Google Antigravity (Gemini Helium, High) · 2026-12-26

- Files modified — `apps/server/src/mcp/{schemas,results,tools}.ts`, `apps/server/src/agent/{prompt,service}.ts`, `apps/server/src/app.ts`, `tests/invariants.test.ts`, `docs/{DECISION,FLOW,TESTING,CHANGELOG,HANDOFF}.md`.
- Decisions — `DEC-111`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/server/src/mcp/tools.ts` `search_restaurants` handler | Optional `searchInput` (`city` omitted unless user names one) | `searchOutput` using saved `profile.city` | Logs non-PII `{ event: "mcp_tool_error", toolName, errorCode, hasExplicitCityArg }` only on `LOCATION_UNAVAILABLE` | `LOCATION_UNAVAILABLE` with actionable omit-city / `/profile` guidance (`results.ts`) |
| `apps/server/src/agent/service.ts` `createAgentService` (`loadProfile`) | Optional `loadProfile(user)` wired in `app.ts` to `(services?.repo ?? store).profile(user)` | Injects fresh non-sensitive `[Saved delivery profile ... city=<city>]` line into turn context (`2000ms` fail-open timeout) | Fresh read per turn; zero stale city cache; zero address/coordinate exposure | Fail-open — MCP tools remain authoritative |

### Stream resilience, error observability & `LOCATION_UNAVAILABLE` scoping (`DEC-112`) · Google Antigravity (Gemini Helium, High) · 2026-12-27

- Files modified — `apps/server/src/agent/{service,routes}.ts`, `apps/server/src/mcp/results.ts`, `apps/web/src/lib/agent-stream.ts`, `apps/web/src/components/chat/chat-workspace.tsx`, `tests/{invariants,web-phase8a}.test.ts`, `docs/{DECISION,FLOW,TESTING,CHANGELOG,HANDOFF}.md`, `README.md`.
- Decisions — `DEC-112`.

| File and function | Purpose and inputs | Returns | Storage and side effects | Errors |
| --- | --- | --- | --- | --- |
| `apps/server/src/agent/service.ts` `consumeModelFullStream`, `classifyProviderError` | AI SDK `fullStream` iterator / thrown provider error | Accumulated text + `ttftMs` / sanitized `{ errorName, httpStatus, providerCode, errorMessage, isRateLimited }` | Logs sanitized non-PII diagnostics in `logTurnMetrics`; `maxRetries: 0` avoids hidden 60s backoff; `loadProfile` logs `agent_profile_load_timeout` at `2000ms` | Rethrows `part.type === "error"`; maps `429`/`RESOURCE_EXHAUSTED` → `429 AI_RATE_LIMITED` |
| `apps/server/src/agent/routes.ts` `POST /api/agent/chat/stream` | Authenticated streaming turn | SSE events + `: keepalive\n\n` every `12000ms` | Cleans up heartbeat interval on completion/disconnect (`finally`) | Client `consumeSseBuffer` ignores comment frames (`invalidFrames === 0`) |
| `apps/web/src/lib/agent-stream.ts` & `apps/web/src/components/chat/chat-workspace.tsx` | SSE `error` / premature close / `finally` | Clears `activeTool` (`PROCESSING…`) and sets `streaming: false` | Never auto-retries turns or mutations | Visible recovery banner without stuck status pill |
