# Catalogue and identity database

## Boundary and connections

The server and maintenance commands use [Prisma 7](https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference) with the PostgreSQL driver adapter. Supabase hosts PostgreSQL in Frankfurt. The web workspace never imports the database package. No Data API or Auth changes are required.

Follow the [Supabase Prisma guide](https://supabase.com/docs/guides/database/prisma) and [TLS guidance](https://supabase.com/docs/guides/platform/ssl-enforcement). The root settings use the session pooler on port 5432. DATABASE_URL is for catalogue maintenance and DIRECT_URL is for Prisma administration. Session pooling supports long-lived clients and migrations without requiring direct IPv6 access. Both maintenance settings must refer to the same project and role. RUNTIME_DATABASE_URL uses a separate restricted role on that project. Use URL-encoded credentials. Keep settings out of the shell history and the browser.

The loader resolves the root file relative to src or dist, parses without injecting its contents into process.env and gives shell values priority. It accepts the Frankfurt AWS session endpoint and postgres database. Driver schema is fixed to twiggy. The [public Supabase CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) in packages/database/supabase-ca.crt is a trust anchor, with no private key. Verify renewal against the dashboard before April 2031. Node verifies the hostname and chain. Prisma uses strict certificate acceptance.

The runtime constructs one PrismaClient lazily per process. Its adapter owns a maximum of three connections with 10 second acquisition and idle limits and a 15 second statement timeout. Each additional process has its own pool. Administration first closes a separate metadata connection. Simultaneous probes share one pending query. The API closes Prisma when its HTTP server drains. A missing setting leaves GET /health usable. GET /health/db waits up to five seconds for SELECT 1. Its deadline bounds the response, while underlying work can finish later within driver limits.

## Schema

```mermaid
erDiagram
  restaurants ||--o{ dishes : serves
  restaurants {
    text id PK
    text name
    text city
    text cuisine
    text description
    float lat
    float lng
    float rating
    text open_hours
    boolean is_open
    int price_band
  }
  dishes {
    text id PK
    text restaurant_id FK
    text name
    Diet veg_type
    boolean jain_friendly
    int spice_level
    string_array allergens
    int price
    int prep_minutes
    float rating
  }
```

The [schema](../packages/database/prisma/schema.prisma) maps Restaurant and Dish to lower-case plural tables. All columns are required. Both ratings are 0–5, latitude ±90 and longitude ±180. Price bands are 1–4. Diet is veg, egg or nonveg. Spice is 0–5. Price is a nonnegative integer in rupees. Preparation takes a positive integral number of minutes. The foreign key restricts deletion and ID updates of referenced parents. IDs are original text and names can repeat. Allergens are ordered text arrays, including empty arrays. Keep descriptions inert and exclude them from model instructions.

The primary keys support ID lookup. Additional B-trees cover (city, is_open, cuisine) and (restaurant_id, veg_type, price). See DEC-018 in the [log](DECISION.md) for trade-offs and deferred GIN evaluation.

## Operation from the repository root

1. Install with `npm.cmd ci`. Run `npm.cmd run db:generate` to emit local ESM TypeScript. The normal build regenerates it. Client generation and validation omit the datasource by default. For offline migration SQL generation only, supply an inert loopback datasource through the shell variable TWIGGY_OFFLINE_DATASOURCE. The diff engine requires this setting even for an empty source. No normal build invokes a migration or seed.
2. Restore the original data files locally. Run `npm.cmd run db:validate` and `npm.cmd run db:check`. Inspect the identity flags, grants and existing objects. Stop on any unexpected schema. Keep the supplied files outside Git.
3. Review the [initial SQL](../packages/database/prisma/migrations/20261223000100_catalogue/migration.sql). The initial diff used Prisma migrate diff with --from-empty --to-schema prisma/schema.prisma --script in packages/database. Range checks, required arrays, restricted privileges and transaction boundaries were added by hand. Never regenerate a deployed migration in place. Future changes need a new reviewed incremental migration.
4. For an authorized deployment run `npm.cmd run db:migrate:deploy` then `npm.cmd run db:migrate:status`. The wrapper enables the real datasource only for administrative CLI commands and suppresses raw CLI output. Prisma tracks the migration under twiggy._prisma_migrations. No shadow database is needed.
5. Run `npm.cmd run db:seed` only for an approved import. Run `npm.cmd run db:verify` to compare the entire supplied snapshot. Repeat the seed to confirm exact matches are skipped. `npm.cmd run test:db` runs migration status and verification without importing data.

## Validation and change handling

Only restaurants.json and dishes.json feed the importer. Use the [offline analyzer](../scripts/analyze_dataset.py) for independent CSV consistency. intents.json remains evaluation input. Strict Zod objects validate fields without coercion or trimming stored strings. Unique IDs must cover R001–R120 and D0001–D3000, all parents must resolve, and the distributions must match the [v1 audit](DATASET_ANALYSIS.md). The eight description deviations are detected by comparing the standard city and cuisine sentence. This check cannot identify every possible injection.

Within one repeatable-read transaction, read only supplied IDs, abort on any differing record, then create missing parents followed by children in batches of 500. Another writer racing a unique key causes a failure and rollback. A pre-commit read checks complete equality including array order, spelling, ratings and flags. The separate verifier runs read-only and repeats the comparison, counts and eight named spot checks. Records outside the supplied IDs are outside the comparison and remain untouched.

For changed files stop and review the difference against the original distribution. A legitimate new snapshot needs versioned validation expectations and an explicitly approved data change for conflicting IDs. Never treat a failed run as proof of zero committed rows after a network interruption. Check read-only state first.

## Access and troubleshooting

The inspected postgres role owns the catalogue and bypasses RLS. Both tables have RLS enabled. Phase 4 added SELECT policies for twiggy_runtime only. PUBLIC, anon, authenticated and service_role lack catalogue grants. Do not reuse this credential in Next.js. Identity uses separate application checks and RLS as described below. See [security](SECURITY.md).

If verification fails, check variable presence, session mode, region, port, CA validity and network reachability without printing configuration. For unexpected history or conflicts, preserve all records and compare deployment status and the intended migration with the owner. Do not reset the database. Keep Studio local and close it immediately after inspection because the role can write.

## Identity migration and runtime provisioning

The additive 20261223000200_identity migration creates IdentityKind and Preference in twiggy, plus four RLS tables. The unique nullable Supabase UUID maps a registered user without modifying auth. An expiry index supports future retention review. One userId primary and foreign key per child enforces at most one profile, default address and token per user. Foreign keys restrict removal. A unique digest index supports exact token lookup.

```mermaid
erDiagram
  users ||--o| user_profiles : owns
  users ||--o| addresses : locates
  users ||--o| evaluation_tokens : authenticates
  users {
    uuid id PK
    uuid supabaseId UK
    IdentityKind kind
    boolean active
    timestamp expiresAt
  }
  user_profiles {
    uuid userId PK,FK
    Preference diet
    int budget
    boolean complete
  }
  addresses {
    uuid userId PK,FK
    boolean simulated
    float lat
    float lng
  }
  evaluation_tokens {
    uuid userId PK,FK
    string digest UK
    timestamp expiresAt
    timestamp revokedAt
  }
```

The migration creates twiggy_runtime as NOLOGIN NOINHERIT. The current project already has the owner-approved login and ignored local setting. Do not rerun provisioning here. For a new authorized project inspect existing names and privileges first. After migration use a trusted administrative psql session over verified TLS. Use the interactive `\password twiggy_runtime` prompt with a unique random password from a password manager, then `ALTER ROLE twiggy_runtime LOGIN`. Configure RUNTIME_DATABASE_URL privately with pooler username twiggy_runtime followed by a dot and project reference. URL-encode the password. Never enter it in a SQL literal or command argument. Verify with `npm.cmd run test:runtime`.

The runtime can use the schema and identity enums, read and insert policy-scoped rows, edit profile and address fields and set revokedAt. There is no grant to change ownership, update user status, delete, write catalogue data or manage migrations. The client checks role attributes, membership, ownership, create rights and RLS on connection. Missing or unsafe runtime settings fail closed. See [session and policy details](AUTHENTICATION.md).

## Phase 4 catalogue access

Migration 20261224000100_catalogue_reads adds two column-level grants and two SELECT policies. No models, indexes, data or credentials changed. The runtime can read required fields except descriptions and price bands on visible restaurants, and the specified dish fields for those restaurants. Missing owner context returns no rows. See [commerce](COMMERCE.md) and [verification](TESTING.md).

## Phase 5A cart tables and RLS

Additive migration 20261224000200_carts creates `carts` and `cart_items` inside `twiggy` with `ON DELETE RESTRICT ON UPDATE RESTRICT` foreign keys to `users`, `restaurants`, `carts` and `dishes`. Constraints enforce `UNIQUE (user_id)` on `carts`, `UNIQUE (cart_id, dish_id)` on `cart_items`, `version >= 0`, `explicit_budget BETWEEN 1 AND 1000000` (when non-null), and `quantity BETWEEN 1 AND 50`.

Least-privilege grants revoke all public and API-role access, grant `twiggy_runtime` `SELECT, INSERT` and scoped column `UPDATE` on `carts` (no `DELETE`, immutable `id`, `user_id`, `created_at`), and `SELECT, INSERT, DELETE` plus `(quantity, updated_at)` `UPDATE` on `cart_items`. RLS policies scope both tables strictly to `current_setting('twiggy.owner', true)`, and `packages/database/src/client.ts` `checkRole` verifies RLS on all six application tables (`users`, `user_profiles`, `addresses`, `evaluation_tokens`, `carts`, `cart_items`). See [cart architecture](CART.md).

## Phase 5B · checkout

[Migration 20261224000300_checkout](../packages/database/prisma/migrations/20261224000300_checkout/migration.sql) adds OrderStatus and five RLS tables under twiggy. Only PLACED is writable. The enum reserves future states. No catalogue changes. Hosted migration history contains a single finished entry with matching SHA-256 `2160bcad87b7b0ae87b70202c42c314173505fbe4dd02502a4ee54e95504d8d8`. Check status with `npm.cmd run db:migrate:status`. Do not redeploy it for verification.

| Table | Guard |
|---|---|
| order_previews | Unique digest, cart version and owner issuance check. Pending preview transitions have column grants only. Expiry checked on use |
| orders | One per preview and cart version. Composite foreign key includes owner and total. Placement must match consumption |
| order_items | One line per purchased dish, checked quantity and subtotal. Owner inherited from order |
| order_events | One initial event per order and status. Owner inherited from order |
| idempotency_records | Primary key over owner, operation and key digest. Result, request fingerprint and expiry |

The runtime can select and insert subject to policies. No deletes or updates to purchases, events, lines or replay rows. Only confirmation, challenge, approval, consumption and invalidation columns of a pending preview are updatable. The database relies on a trusted server to select the local owner and verify consent. See [checkout](CHECKOUT.md) for the ER diagram and retention implications. Run `npm.cmd run test:runtime` for restricted rollback-only verification.

## Phase 5C · order lifecycle and simulator

[Migration 20261224000400_order_lifecycle](../packages/database/prisma/migrations/20261224000400_order_lifecycle/migration.sql) adds `OrderTransitionSource` (`checkout`, `simulator`, `user`), additive lifecycle columns on `orders` (`updatedAt`, `acceptedAt`, `preparingAt`, `outForDeliveryAt`, `deliveredAt`, `cancelledAt`, `cancellationReason`, `nextStatus`, `nextTransitionAt`, `simulationAccelerated`) and additive event columns on `order_events` (`eventId`, `sequence`, `previousStatus`, `source`, `reason`). Hosted checksum matches local SHA-256 `b5ab6093671d4c88c9906b8145bce08c7e048f396acb212f2087369740e6df7a`.

Existing pre-5C orders (3 `PLACED` rows) had `updatedAt` backfilled from `placed` and kept `nextStatus = NULL` / `nextTransitionAt = NULL` so legacy records are never unexpectedly mutated on boot; their `order_events` rows received `sequence = 1`, `previousStatus = NULL`, `source = 'checkout'` and generated `eventId`.

New protections: partial index `orders_pending_transition_idx`, deterministic history index `orders_owner_placed_id_idx`, transition/timestamp `CHECK` constraints, `UNIQUE ("eventId")` and `UNIQUE ("orderId", "sequence")`, `BEFORE UPDATE` trigger `twiggy.enforce_order_update()`, owner-scoped cancellation `UPDATE` grant/policy (`cancel_own_order`), tightened `order_events` policies (`read_own_events`, `insert_initial_event`, `insert_cancel_event`), and original `SECURITY DEFINER` worker `twiggy.advance_due_orders(...)` (`search_path = pg_catalog, twiggy`, `FOR UPDATE SKIP LOCKED`, limited transition fields, subsequently hardened below). See [order lifecycle](ORDER_LIFECYCLE.md).

### Corrective migration · Codex · 2026-12-24

[20261224000500_lifecycle_guards](../packages/database/prisma/migrations/20261224000500_lifecycle_guards/migration.sql) was reviewed and applied once. All seven hosted migration checksums matched. The new SHA-256 is `38d1c1a23f5bec522a59ca6ed8731a82ec2a65df0b160808e2fe3095d594ff27`. No earlier SQL changed. Do not redeploy either 5C migration to the verified project.

`orders.stageSeconds` is an immutable three-element positive integer array with a constant default. New runtime placements require a valid initial schedule. `seal_order_lines` closes line insertion on the first event. Event RLS and the deferred trigger enforce matching state changes. Both definers use qualified names and `pg_catalog, pg_temp`. The worker uses statement time and stored delays. See [lifecycle](ORDER_LIFECYCLE.md) and [security](SECURITY.md).

All 31 application timestamp columns (plus 3 in `_prisma_migrations`, 34 `timestamptz` columns total in `twiggy`, 0 naive) were verified as `timestamptz(3)` with Prisma `@db.Timestamptz(3)`. The hosted session reported UTC before and after. No timezone setting or prior instant was changed for display. During `P5C-002`, all seven local LF migration SHA-256 checksums, function definitions (`advance_due_orders`, `enforce_order_update`, `require_transition_event`), deferred trigger `order_transition_has_event`, and RLS policies were independently re-verified read-only.

## Phase 7A · deployed migration `20261225000100_mcp_delegations`

[`20261225000100_mcp_delegations/migration.sql`](../packages/database/prisma/migrations/20261225000100_mcp_delegations/migration.sql) adds `twiggy.mcp_delegations` (`id`, `userId` FK to `users(id)`, unique SHA-256 `digest`, `audience` CHECK `'mcp:twiggy'`, `scope` CHECK `= ARRAY['mcp:tools']::TEXT[]`, `createdAt`, `expiresAt` bounded `> createdAt AND <= createdAt + 10 minutes`, nullable `revokedAt`) with least-privilege `twiggy_runtime` grants (`SELECT`, `INSERT`, `UPDATE ("revokedAt")` only; no `DELETE`, no `PUBLIC`/`anon`/`authenticated`/`service_role` access) and RLS policies scoped to `twiggy.delegation_digest` / `twiggy.owner` (`issue_delegation` additionally verifies `users.kind = 'registered' AND active = true`; `revoke_delegation` repeats ownership/digest in both `USING` and `WITH CHECK`).

**Status:** **Authorized by owner and deployed on 2026-12-25.** Hosted `twiggy._prisma_migrations` matches **8/8** local LF migrations byte-for-byte (`20261225000100_mcp_delegations` SHA-256: `45f0adeaab8363af421b6106d8a161718c8b7295dc826ef5d6dae8a8e5f7a07f`). `packages/database/src/client.ts` now enforces `relrowsecurity` across all **12** application tables (`=12`), and `scripts/verify-runtime.mjs` tests column grants, CHECK constraints, evaluation-user refusal, cross-user denial, digest lookup, single-use revocation, and pooled `twiggy.delegation_digest` reset inside a rolled-back transaction.

## Phase 7B · deployed migration `20261225000200_agent_conversations`

[`20261225000200_agent_conversations/migration.sql`](../packages/database/prisma/migrations/20261225000200_agent_conversations/migration.sql) adds `twiggy.agent_conversations` and `twiggy.agent_messages` with strict owner RLS (`read_own_conversations`, `insert_own_conversations` checking `users.active = true`, `update_own_conversations`, `delete_own_conversations`, `own_messages`, `insert_own_message`), explicit FKs on both `"userId"` (`ON DELETE RESTRICT`) and `"conversationId"` (`ON DELETE CASCADE`), least-privilege `twiggy_runtime` grants (no `PUBLIC`/`anon`/`authenticated`/`service_role` access; no `UPDATE`/`DELETE` on `agent_messages`), and DB-level `CHECK` constraints blocking plaintext `"confirmationId":`, `tg_eval_`/`tg_del_`, and `AIza...` patterns plus bounding JSONB sizes (`65536`/`16384` bytes).

**Status:** **Authorized by owner and deployed on 2026-12-25.** Hosted `twiggy._prisma_migrations` matches **9/9** local LF migrations byte-for-byte (`20261225000200_agent_conversations` SHA-256: `f0b19bfa6a1e959d6158bba966057b7e0ffb2be6bd8092183969b250322ec6e7`). `packages/database/src/client.ts` enforces `relrowsecurity` across all **14** application tables (`=14`; **`16/16`** total including `restaurants` & `dishes`). `scripts/verify-runtime.mjs` tests secret-pattern CHECKs, cross-user denial, cascade delete, grants, and pooled reset.
