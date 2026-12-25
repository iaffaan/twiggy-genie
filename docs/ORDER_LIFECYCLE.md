# Order lifecycle, tracking, cancellation and persistent simulator

Phase 5C implements the full order state machine, persistent lifecycle event history, tracking and history endpoints, transactional user cancellation, and a restart-safe PostgreSQL-backed order simulator. SSE streaming, MCP tools (`track_order`, `cancel_order`), Gemini integration, and frontend redesign remain out of scope for later phases.

## State machine

```mermaid
stateDiagram-v2
  [*] --> PLACED: checkout (source=checkout, seq=1)
  PLACED --> ACCEPTED: simulator (seq=2)
  ACCEPTED --> PREPARING: simulator (seq=3)
  PREPARING --> OUT_FOR_DELIVERY: simulator (seq=4)
  OUT_FOR_DELIVERY --> DELIVERED: simulator (seq=5)
  PLACED --> CANCELLED: user (seq=2)
  ACCEPTED --> CANCELLED: user (seq=3)
  DELIVERED --> [*]
  CANCELLED --> [*]
```

Application helpers in `packages/commerce/src/lifecycle/state-machine.ts` define legal transitions and validate cancellation. Automatic transitions are enforced directly by PostgreSQL (`orders_schedule_check`, `orders_lifecycle_timestamps_check`, `order_events_transition_check`, `BEFORE UPDATE` trigger `twiggy.enforce_order_update()`, and RLS policies):

- **Valid forward steps**: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (`source = 'simulator'`).
- **Cancellation policy**: allowed only from `PLACED` (`seq = 2`) or `ACCEPTED` (`seq = 3`) via `source = 'user'`. Rejected after preparation starts (`PREPARING`, `OUT_FOR_DELIVERY` → `409 ORDER_NOT_CANCELLABLE`; `DELIVERED` → `409 ORDER_ALREADY_DELIVERED`; `CANCELLED` → `409 ORDER_ALREADY_CANCELLED`).
- **Terminal states**: `DELIVERED` and `CANCELLED` have `nextStatus = NULL` and `nextTransitionAt = NULL`. No backward, skipped, duplicate, or arbitrary client-supplied status changes are permitted.
- **Immutable receipt vs live status**: `POST /api/orders` and `GET /api/orders/:orderId` preserve the exact Phase 5B immutable purchase receipt (`status: "PLACED"`). Live status, timeline, timestamps, and cancellation eligibility are served from `GET /api/orders/:orderId/tracking` and `GET /api/orders`.

## Persistent order simulator

```mermaid
flowchart TD
  Start[Server startup] --> Tick[Immediate catch-up tick]
  Tick --> Call[twiggy.advance_due_orders via restricted role]
  Call --> Idx[Partial index orders_pending_transition_idx]
  Idx --> Lock[SELECT ... FOR UPDATE SKIP LOCKED LIMIT batch]
  Lock --> Step[Advance 1 legal step + insert order_events row]
  Step --> Loop{More overdue steps or rows? <= maxPasses}
  Loop -- yes --> Call
  Loop -- no --> Wait[setTimeout pollIntervalMs, unref]
  Wait --> Tick
  Stop[SIGINT / SIGTERM] --> Drain[Clear timer, await in-flight tick, disconnect]
```

Key reliability properties:

- **PostgreSQL-persisted schedule**: `nextStatus` and `nextTransitionAt` live on `twiggy.orders`, indexed by the partial B-tree `orders_pending_transition_idx` to support bounded pending-row lookups.
- **Zero per-order timers**: one chained `setTimeout` loop per server process (no overlapping ticks, unref'd timer, graceful stop before `disconnect()`).
- **Accelerated demonstration schedule**: defaults `PLACED` immediately, `ACCEPTED` at `+15s`, `PREPARING` at `+30s`, `OUT_FOR_DELIVERY` at `+60s`, `DELIVERED` at `+90s`, strictly distinguished from customer-facing `etaMinutes` via `simulationAccelerated: true`.
- **Restart & overdue recovery**: startup triggers an immediate catch-up tick. Overdue orders step through every intermediate stage (`15s`, `30s`, `60s`, `90s`) in exact chronological order using `GREATEST(nextTransitionAt, updatedAt)` so no stage is ever skipped.
- **Multi-worker safety**: `FOR UPDATE SKIP LOCKED` ensures concurrent workers process disjoint orders with zero duplicate transitions or events.
- **Legacy Phase 5B orders**: pre-5C orders retain `status = 'PLACED'`, `nextStatus = NULL`, `nextTransitionAt = NULL`, and `updatedAt = placed` so historical test records are never unexpectedly mutated on boot; they remain trackable (`simulatorScheduled: false`) and cancellable.

### Environment configuration

| Variable | Default | Bounds | Purpose |
| --- | --- | --- | --- |
| `SIMULATOR_ENABLED` | `true` | `true` / `false` | Enables the worker in `apps/server/src/runtime.ts` after binding |
| `SIMULATOR_POLL_INTERVAL_MS` | `2000` | `500..60000` | Delay between chained poll ticks |
| `SIMULATOR_BATCH_SIZE` | `20` | `1..50` | Maximum orders locked per batch |
| `SIMULATOR_ACCEPTED_SECONDS` | `15` | `1..86400` | Cumulative offset from `placed` to `ACCEPTED` |
| `SIMULATOR_PREPARING_SECONDS` | `30` | `2..86400` | Cumulative offset to `PREPARING` |
| `SIMULATOR_OUT_FOR_DELIVERY_SECONDS` | `60` | `3..86400` | Cumulative offset to `OUT_FOR_DELIVERY` |
| `SIMULATOR_DELIVERED_SECONDS` | `90` | `4..86400` | Cumulative offset to `DELIVERED` |

Schedule offsets must be strictly increasing (`accepted < preparing < outForDelivery < delivered`).

## Security and narrowly scoped worker privileges

- `twiggy_runtime` keeps strict per-owner RLS isolation on `orders` and `order_events`. It can `UPDATE` **only** `(status, updatedAt, cancelledAt, cancellationReason, nextStatus, nextTransitionAt)` on owned `PLACED`/`ACCEPTED` orders via policy `cancel_own_order`. All snapshot/money columns remain non-updatable.
- `order_events` replaces the permissive Phase 5B `own_events` policy with explicit `read_own_events`, `insert_initial_event` (`PLACED`, `seq=1`, `source='checkout'`), and `insert_cancel_event` (`CANCELLED`, `previousStatus IN ('PLACED','ACCEPTED')`, `seq IN (2,3)`, `source='user'`). No runtime `UPDATE` or `DELETE`.
- The simulator executes `twiggy.advance_due_orders(p_limit, p_now, p_a2p, p_p2o, p_o2d)` — a `SECURITY DEFINER` function owned by `postgres` with locked `SET search_path = pg_catalog, pg_temp`, revoked from `PUBLIC`/`anon`/`authenticated`/`service_role`, granted `EXECUTE` strictly to `twiggy_runtime`. It returns **only** `(order_id, previous_status, new_status, transition_at)` — zero owner IDs, addresses, items, totals, or credentials.
- Defense-in-depth trigger `twiggy.enforce_order_update()` blocks immutable field edits, backward/skipped transitions, and any edits to terminal orders.

## HTTP API contract

All routes require authentication (registered HttpOnly cookie or evaluation bearer), set `Cache-Control: no-store`, enforce origin checks on browser writes, and never expose private street addresses, coordinates, confirmation IDs, challenge IDs, or internal approval evidence.

| Method and path | Query / Body | Response |
| --- | --- | --- |
| `GET /api/orders` | `?page=1&limit=20` (`limit <= 50`) | `orderHistoryResponseSchema` (`items` sorted `placed DESC, id DESC`, `pagination`) |
| `GET /api/orders/:orderId` | None | Immutable Phase 5B `receiptSchema` (`status: "PLACED"`) |
| `GET /api/orders/:orderId/tracking` | None | `orderTrackingSchema` (current `status`, `timestamps`, chronological `timeline`, `etaMinutes`, `simulationAccelerated`, `simulatorScheduled`, `cancellationEligible`, `cancellationReason`, immutable item snapshots) |
| `POST /api/orders/:orderId/cancel` | Optional `{ reason?: string }` (1–300 chars) and `Idempotency-Key` | `orderTrackingSchema` with `status: "CANCELLED"` |

### Cancellation and concurrency resolution

1. Reuses `locked()` (owner context + advisory locks `1` then `2`) and optional `replay()` (`operation: "cancel"`).
2. Reads current order status through `receipt_read` (avoiding `FOR UPDATE` RLS hiding non-cancellable states as `404`).
3. Rejects invalid UUID (`400 INVALID_ORDER_ID`), missing/foreign order (`404 ORDER_NOT_FOUND`), `CANCELLED` (`409 ORDER_ALREADY_CANCELLED`), `DELIVERED` (`409 ORDER_ALREADY_DELIVERED`), or `PREPARING`/`OUT_FOR_DELIVERY` (`409 ORDER_NOT_CANCELLABLE`).
4. Executes conditional `UPDATE ... WHERE id = $1 AND owner = $2 AND status = $3`. The worker skips locked rows and never requests the owner advisory locks. This avoids a reverse lock dependency in the reviewed paths.
5. If a concurrent transition wins the row, retries once inside `READ COMMITTED`: a `PLACED → ACCEPTED` race completes cleanly as `ACCEPTED → CANCELLED` (`seq = 3`); a race into `PREPARING`/`DELIVERED`/`CANCELLED` returns the exact conflict status.
6. Inserts the `order_events` row atomically in the same transaction; any failure rolls back both status and event.

### Error codes

| Code | HTTP | Meaning |
| --- | ---: | --- |
| `INVALID_ORDER_ID` | 400 | Malformed UUID in tracking/cancel path |
| `INVALID_CANCEL_REQUEST` | 400 | Unknown field (e.g. `status`, `userId`) or invalid reason |
| `INVALID_REQUEST` | 400 | Invalid pagination or disallowed query parameters |
| `UNAUTHORIZED` | 401 | Missing, invalid, expired, or revoked credentials |
| `ORDER_NOT_FOUND` | 404 | Unknown or foreign order UUID |
| `ORDER_ALREADY_CANCELLED` | 409 | Order already in `CANCELLED` (unkeyed repeat) |
| `ORDER_ALREADY_DELIVERED` | 409 | Order already in `DELIVERED` |
| `ORDER_NOT_CANCELLABLE` | 409 | Order is `PREPARING` or `OUT_FOR_DELIVERY` |
| `IDEMPOTENCY_CONFLICT` | 409 | Same `Idempotency-Key` reused with a different payload or expired |

## Future reuse (Phase 6+ boundaries)

- Future MCP `track_order` and `cancel_order` tools will call `OrderLifecycleService.trackOrder` and `OrderLifecycleService.cancelOrder` directly with the authenticated identity.
- Future SSE/WebSocket updates (Phase 9) can poll or tail `order_events` ordered by `(orderId, sequence)` using `eventId` as the event ID without altering schema or transition logic.
- No real payment or refund processing is performed or implied.

## Independent review amendments · Codex · DEC-061 through DEC-065

The [corrective migration](../packages/database/prisma/migrations/20261224000500_lifecycle_guards/migration.sql) retains the original worker signature for rolling compatibility. PostgreSQL checks eligibility against `statement_timestamp()`. The supplied timestamp and three delays have no scheduling authority. Checkout persists the first deadline plus `stageSeconds`, the three positive gaps between the four deadlines. Defaults are 15, 30 and 30 seconds. Changing the environment affects future purchases. Recovery records scheduled instants even if a poll occurs later. A transaction with an owner set processes only that owner. An unscoped worker can advance all due rows. Treat returned order IDs as private operational data.

For each purchase, write the lines before the checkout event seals them. For a cancellation, the event must match the cancelled order's owner, timestamp, reason, prior stage and sequence. At commit, `order_transition_has_event` checks the corresponding history for each insert or transition. A missing companion event aborts the transaction. The tracking read uses one repeatable snapshot for status, line items and history.

The API emits ISO 8601 UTC timestamps. Customer-facing tracking must use `formatCustomerTime` in `@twiggy/shared` (Asia/Kolkata by default). Keep simulated event times separate from ETA minutes. See [verification](TESTING.md) for the isolated restart and cookie test boundary.

## Phase 5C requirement traceability matrix · P5C-002

Audit performed by Google Antigravity (Gemini Helium, Extra High) against actual source code, SQL migrations, hosted Supabase read-only checks, automated suite (`254` tests), Codex review evidence, and owner-performed manual verification.

| Requirement | Implementation | DB enforcement | Automated evidence | Live / manual evidence | Status | Gaps / notes |
| --- | --- | --- | --- | --- | --- | --- |
| Complete lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) + terminal `CANCELLED` | `packages/commerce/src/lifecycle/state-machine.ts` (`LIFECYCLE_PROGRESSION`, `canTransition`, `assertValidTransition`, `nextSimulatorStatus`) | `orders_schedule_check`, `orders_lifecycle_timestamps_check`, `order_events_transition_check`, `twiggy.enforce_order_update()`, `order_transition_has_event` | `tests/order-lifecycle.test.ts` (full `6 × 6 × 3` matrix, lifecycle boundaries) | Owner port `4000`, Antigravity `46151`, Codex `46160` (`scripts/verify-order-lifecycle.ps1`) | PASS | None |
| Cancellation policy (`PLACED`/`ACCEPTED` only; reject after `PREPARING`) | `state-machine.ts` (`CANCELLABLE_STATUSES`, `assertCanCancel`), `service.ts` (`cancelOrder`) | `cancel_own_order` RLS (`USING status IN ('PLACED','ACCEPTED')`), `insert_cancel_event` RLS | `tests/order-lifecycle.test.ts` (all 6 statuses, repeat cancel, keyed replay) | `scripts/verify-runtime.mjs` + `runtime-checkout.mjs`; live `200,409` race & `409` delivered | PASS | No payment/refund processing (out of scope) |
| Prevent invalid, backward, skipped, duplicate, terminal & forged status changes | `state-machine.ts`, `packages/shared/src/lifecycle.ts` (`cancelOrderInputSchema` strict) | `enforce_order_update()`, `PK (orderId, status)`, `UNIQUE (orderId, sequence)`, `UNIQUE (eventId)`, `order_transition_has_event` | `tests/order-lifecycle.test.ts` (forged `status`/`userId` `400`, trigger errors) | `runtime-checkout.mjs` (`22023`, `23505`, `23514`, `42501`); hosted anomaly scan (`0` anomalies) | PASS | None |
| Immutable Phase 5B snapshots & `PLACED` receipts | `packages/commerce/src/checkout/service.ts` (`receipt`, `purchase`) | `seal_order_lines` RLS, `enforce_order_update()` immutable column list, non-updatable column grants | `tests/checkout.test.ts` + `tests/order-lifecycle.test.ts` (catalogue mutated after order, receipt post-cancel) | Live `verify-order-lifecycle.ps1` receipt equality after `DELIVERED` | PASS | None |
| Legacy Phase 5B order preservation policy | `20261224000400_order_lifecycle/migration.sql` (`nextStatus = NULL`, `updatedAt = placed`) | Constant default `stageSeconds = [15,30,30]`; `scheduled_purchase` applies to new inserts | `tests/order-lifecycle.test.ts` | Hosted DB read: 3 pre-5C `PLACED` rows unscheduled, backfilled `seq=1` `PLACED` event | PASS | `K25` intentionally preserved by design |
| Persistent simulator schedule (15/30/60/90s, validated env, separate from `etaMinutes`) | `packages/commerce/src/lifecycle/simulator.ts` (`readSimulatorConfig`, `validateSimulatorSchedule`, `stageDeltas`, `initialTransitionAt`) | `orders.nextStatus`, `orders.nextTransitionAt`, `orders.stageSeconds`, `orders.simulationAccelerated`, partial index `orders_pending_transition_idx` | `tests/order-lifecycle.test.ts` (config validation, fake-clock `14.999s`/`15s`/`30s`/`60s`/`90s`) | Owner & live runs verified `etaMinutes=27` distinct from `simulationAccelerated=true` | PASS | None |
| Trusted DB clock & immutable cadence (`DEC-061`) | `simulator.ts` (`advanceBatch` passes `statement_timestamp()`) | `20261224000500_lifecycle_guards` (`twiggy.advance_due_orders` checks `statement_timestamp()` and `o."stageSeconds"`) | `scripts/runtime-checkout.mjs` (+1y caller rejected, -1d/1s caller uses stored 15s/30s) | Hosted `npm.cmd run test:runtime` passed | PASS | None |
| Restart & overdue recovery (no skipped stages, bounded batches, graceful start/stop) | `simulator.ts` (`createOrderSimulator`, `runPasses`, `stop`), `apps/server/src/runtime.ts` (`startServer`, `shutdown`) | `orders_pending_transition_idx`, `LIMIT` `1..50`, `GREATEST(nextTransitionAt, updatedAt)` | `tests/order-lifecycle.test.ts` (`120s` overdue catch-up), `tests/lifecycle-review.test.ts` (drain, stop/start, `EADDRINUSE`) | `scripts/verify-lifecycle-restart.mjs 46159` (`K26`, row-lock handoff across 37s downtime, 5 unique events) | PASS | Row-level isolation on shared DB (no global downtime needed) |
| Multi-worker safety & duplicate event prevention | `simulator.ts`, `service.ts` (`cancelOrder` CAS + 1 retry) | `FOR UPDATE SKIP LOCKED`, `PK (orderId, status)`, `UNIQUE (orderId, sequence)`, `UNIQUE (eventId)` | `tests/order-lifecycle.test.ts` (parallel ticks, concurrent cancels, `PLACED→ACCEPTED` & `ACCEPTED→PREPARING` races) | Live concurrent cancel `200,409`; earlier multi-worker run with `PID 5032`; hosted `0` duplicate events | PASS | None |
| Cancellation event integrity & atomic rollback (`DEC-062`) | `service.ts` (`cancelOrder`), `checkout/service.ts` (`purchase`) | `insert_initial_event`, `insert_cancel_event`, `seal_order_lines`, deferred `order_transition_has_event` (`require_transition_event`) | `tests/order-lifecycle.test.ts` (event insert failure rolls back order update) | `runtime-checkout.mjs` (`42501` forged/mismatched/late lines, `23514` missing event) | PASS | None |
| Startup bind safety & sanitized diagnostics (`DEC-064`) | `apps/server/src/index.ts`, `apps/server/src/runtime.ts` (`failureEvent`, `server.once("listening")`) | N/A | `tests/lifecycle-review.test.ts` (allowlisted codes + occupied-port subprocess `exit 1`, `EADDRINUSE`, no false `listening`) | Verified in `npm.cmd run test` | PASS | Original owner startup incident lacked error code/PID |
| Tracking, receipt, history & cancel REST endpoints | `apps/server/src/orders.ts` (`GET /orders`, `GET /orders/:id`, `GET /orders/:id/tracking`, `POST /orders/:id/cancel`), `apps/server/src/app.ts` | Owner-scoped RLS (`receipt_read`, `read_own_events`, `cancel_own_order`), `RepeatableRead` on `trackOrder` | `tests/order-lifecycle.test.ts` (pagination, sorting, invalid/unknown UUIDs, cross-user `404`, `no-store`, no PII/secrets, mock registered cookie) | Evaluation bearer live checks passed (`4000`, `46151`, `46160`) | PARTIAL | `K27`: live registered-cookie tracking/cancel unverified (mocked only) |
| Narrowly scoped worker DB privileges & RLS | `packages/database/src/client.ts` | `advance_due_orders` (`SECURITY DEFINER`, `postgres` owner, `search_path=pg_catalog, pg_temp`, `EXECUTE` only to `twiggy_runtime`, zero PII columns); `require_transition_event` (all exec revoked) | `scripts/verify-runtime.mjs` + `scripts/runtime-checkout.mjs` | Hosted `pg_proc`/`pg_trigger`/`pg_policies` inspection + `npm.cmd run test:runtime` | PASS | Returned `order_id` UUID treated as private operational data |
| UTC storage & Asia/Kolkata display helper (`DEC-065`) | `packages/shared/src/time.ts` (`customerTimeZone`, `formatCustomerTime`) | Hosted `TimeZone='UTC'`, 31 application `timestamptz(3)` columns (`+3` `_prisma_migrations` = 34 total) | `tests/lifecycle-review.test.ts` (IST midnight + offset-equivalent expiry) | Hosted DB timezone & column inspection | PASS | Live Supabase expiry cycle remains untested (`K17`) |
| Reusable transport-independent services for MCP (`track_order`, `cancel_order`) | `packages/commerce/src/lifecycle/` (zero Express/Next/Gemini/MCP imports) | Same RLS & transactions | Used directly by tests & REST adapter | N/A | PASS | MCP transport itself deferred to Phase 6 |
| Zero new dependencies & clean migrations | `package.json`, `package-lock.json`, `.gitattributes`, `20261224000400_order_lifecycle`, `20261224000500_lifecycle_guards` | 7/7 hosted migrations finished, unrolled back, matching LF SHA-256 | `npm.cmd run verify` (`254` tests, build, lint, format, typecheck, docs) | `db:migrate:status`, `db:verify` (120 restaurants, 3,000 dishes) | PASS | None |
| SSE / WebSocket live streaming, MCP tools, Gemini agent, frontend redesign | Out of scope per Phase 5C boundary | N/A | N/A | N/A | DEFERRED BY DESIGN | Planned for Phases 6–9 |
| External high-value MCP approval (`DEC-053`) | Preserved intact | Existing Phase 5B checks unchanged | Phase 5B `checkout.test.ts` passing | Owner previously verified refusal above ₹2,000 | DEFERRED BY DESIGN | Phase 6 design/test requirement (`K23`) |

## MCP purchase handoff · P6B2A-001

place_order returns the immutable PLACED receipt projected to public fields. It remains PLACED on a keyed replay even if a worker has advanced the order. The same checkout transaction creates the first event and freezes the next ACCEPTED instant and stage delays. Disabling a local poller leaves the schedule intact and does not stop other workers. The live SDK verifier reads existing owner-scoped REST history and tracking to count orders and initial events.

## MCP tracking and cancellation · P6B2B-001

`track_order` and `cancel_order` now share the exact `createOrderLifecycleService()` instance passed to Express order routes (`DEC-082`). No second simulator, internal HTTP loopback or direct Prisma query exists in MCP handlers. `track_order` omits `delivery.label`, `nextStatus`, `nextTransitionAt`, and unset nullable keys (`DEC-083`); `cancel_order` validates `reason` (1–300 chars, no ASCII `< 32` or `127`), advertises `idempotentHint: false` truthfully, returns `simulated: true` with explicit non-payment messaging, and reuses `operation: "cancel"` durable replay (`DEC-084`). See [MCP.md](MCP.md#order-tracking-and-cancellation-over-mcp--phase-6b-2b).

## Conversational tracking & confirmed cancellation · Phase 7B (`P7B-001`)

Gemini calls `track_order` to inspect order status and emits `order_tracking`. Cancellation requests record `pendingCancellation` (TTL `5 min`) and emit `cancellation_confirmation`; Gemini itself cannot invoke `cancel_order`. Only an explicit subsequent affirmative (`Yes, cancel.` / `Haan cancel kar do.`) inside the same conversation triggers `cancel_order` over MCP with deterministic `cnl-` idempotency key and emits `order_cancelled`. See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md).
