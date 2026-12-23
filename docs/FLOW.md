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
