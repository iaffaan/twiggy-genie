# Persistent cart and deterministic safety

Phase 5A implements single-restaurant persistent carts, deterministic server-side safety guardrails, pricing/ETA calculations, optimistic concurrency versioning, and atomic item replacement inside `@twiggy/commerce` and Express. Phase 5B extends these controls through [checkout](CHECKOUT.md). Tracking and cancellation remain pending.

## Architecture

```mermaid
flowchart TD
  Client[HTTP client or future MCP tool] --> Auth[authenticate + profile reload]
  Auth --> Route[apps/server/src/cart.ts]
  Route --> Service[createCartService in packages/commerce/src/cart/service.ts]
  Service --> Valid[validation.ts: profile, diet, allergen, quantity]
  Service --> Price[pricing.ts: totals, delivery, ETA, budgets]
  Service --> Repo[repository.ts: prismaCartStore]
  Repo --> Tx[PostgreSQL transaction: twiggy.owner + advisory lock]
  Tx --> DB[(twiggy.carts + twiggy.cart_items + catalogue RLS)]
```

All business rules live in `packages/commerce/src/cart/` with zero dependencies on Express, Next.js, React, Gemini, or MCP transport. Future `add_to_cart` and `view_cart` MCP tools will call the exact same `CartService` methods with a server-resolved `Profile`.

## Database schema

Phase 5A adds two tables inside the `twiggy` schema via [migration 20261224000200_carts](../packages/database/prisma/migrations/20261224000200_carts/migration.sql):

```mermaid
erDiagram
  users ||--o| carts : owns
  restaurants ||--o{ carts : supplies
  carts ||--o{ cart_items : contains
  dishes ||--o{ cart_items : identifies
  carts {
    uuid id PK
    uuid user_id UK,FK
    text restaurant_id FK
    int version
    int explicit_budget
    text_array extra_allergens
    Preference extra_diet
    timestamptz created_at
    timestamptz updated_at
  }
  cart_items {
    uuid id PK
    uuid cart_id FK
    text dish_id FK
    int quantity
    timestamptz created_at
    timestamptz updated_at
  }
```

Key invariants and constraints:

- **One active cart per user**: `UNIQUE (user_id)` on `carts`.
- **Empty cart has no restaurant**: `restaurant_id` is nullable; set to `NULL` transactionally when the final item is removed or the cart is cleared.
- **One line per dish**: `UNIQUE (cart_id, dish_id)` on `cart_items`. Identically named dishes with different IDs (e.g., `D0003` and `D0004`) stay distinct.
- **Monotonic non-negative version**: `CHECK (version >= 0)`. Carts start at `version = 0` and are never deleted by runtime.
- **Per-dish quantity limit**: `CHECK (quantity BETWEEN 1 AND 50)` (`MAX_CART_ITEM_QUANTITY = 50`), supporting the ten-serving intent while preventing overflow.
- **Authoritative prices only**: client prices, subtotals, fees, totals, and approval flags are never stored or accepted.
- See [database](DATABASE.md) for the additive checkout tables.

## Row Level Security and least-privilege grants

All privileges on `carts` and `cart_items` are revoked from `PUBLIC`, `anon`, `authenticated`, and `service_role`. The restricted `twiggy_runtime` role receives:

- `SELECT, INSERT` on `carts` and `UPDATE` only on `(restaurant_id, version, explicit_budget, extra_allergens, extra_diet, updated_at)`. No `DELETE` grant on `carts`, and no `UPDATE` on `id`, `user_id`, or `created_at`.
- `SELECT, INSERT, DELETE` on `cart_items` and `UPDATE` only on `(quantity, updated_at)`. No `UPDATE` on `id`, `cart_id`, `dish_id`, or `created_at`.

RLS policies require `current_setting('twiggy.owner', true)` to match `carts.user_id` (and for `carts` insert, the owner must be active and unexpired). `cart_items` policies check ownership via `EXISTS (SELECT 1 FROM twiggy.carts ...)`. Every transaction calls `SELECT set_config('twiggy.owner', $owner, true)`, so pooled connections never leak identity across requests and missing owner context returns zero rows.

## API contract

All routes live under `/api`, require authentication (registered HttpOnly cookie or evaluation bearer via `authenticate(services, true)`), set `Cache-Control: no-store`, enforce exact Origin on browser writes, and use strict Zod schemas that reject unknown fields (such as `userId`, `unitPrice`, `subtotal`, `deliveryFee`, `total`, or `requiresHighValueApproval`).

| Method and path | Body / Query | Behavior |
| --- | --- | --- |
| `GET /api/cart` | None | Returns the persisted cart (lazily created at `version: 0` if absent), revalidated against current profile and catalogue. Never increments version. |
| `POST /api/cart/items` | `{ dishId, quantity?, expectedVersion?, maxTotal?, excludeAllergens?, diet? }` | **ADD** semantics. Defaults `quantity` to `1`. Existing dish quantity is incremented (`existing + quantity`). Rejects conflicts, safety violations, and overflow. |
| `PATCH /api/cart/items/:dishId` | `{ quantity, expectedVersion? }` | **SET** semantics. Sets final quantity directly (does not increment). No-op (`quantity === existing`) preserves version. Blocks increases on ineligible items. |
| `DELETE /api/cart/items/:dishId` | Optional `expectedVersion` (query or body) | Removes the cart line. Clears `restaurant_id` if it was the last item. Allowed even for stale or RLS-hidden items. |
| `POST /api/cart/items/:dishId/replace` | `{ replacementDishId, quantity?, expectedVersion?, maxTotal?, excludeAllergens?, diet? }` | Atomically replaces `quantity` (or all existing servings when omitted) of `:dishId` with `replacementDishId` in one transaction, incrementing version once. |
| `DELETE /api/cart` | Optional `expectedVersion` (query or body) | Clears all items and resets `restaurant_id` to `NULL`. Preserves cart ID, monotonic version, and active safety restrictions. Idempotent when already empty. |

### Response shape

```json
{
  "id": "cart-uuid",
  "version": 1,
  "restaurant": {
    "id": "R025",
    "name": "Dosa Co 25",
    "isOpen": true,
    "openHours": "09:00-23:00"
  },
  "items": [
    {
      "dishId": "D0618",
      "name": "Kadai Paneer (Regular)",
      "quantity": 1,
      "unitPrice": 272,
      "subtotal": 272,
      "vegType": "veg",
      "jainFriendly": false,
      "spiceLevel": 4,
      "prepMinutes": 15,
      "allergens": ["dairy"],
      "eligible": true,
      "reasons": []
    }
  ],
  "itemCount": 1,
  "distinctItemCount": 1,
  "subtotal": 272,
  "deliveryFee": 0,
  "total": 272,
  "distanceKm": 2.1,
  "travelMinutes": 7,
  "etaMinutes": 22,
  "defaultBudget": 500,
  "explicitBudget": null,
  "extraAllergens": [],
  "extraDiet": null,
  "exceedsDefaultBudget": false,
  "exceedsExplicitBudget": false,
  "requiresHighValueApproval": false,
  "checkoutEligible": true,
  "warnings": []
}
```

Empty carts return `restaurant: null`, `items: []`, `itemCount: 0`, `distinctItemCount: 0`, `subtotal: 0`, `deliveryFee: 0`, `total: 0`, `distanceKm: null`, `travelMinutes: null`, `etaMinutes: null`, `checkoutEligible: false`.

## Deterministic safety rules

```mermaid
flowchart TD
  Req[Add or replace request] --> Auth[Authenticate and reload profile]
  Auth --> Zod[Strict Zod validation]
  Zod --> Tx[Open locked transaction]
  Tx --> Ver{expectedVersion matches?}
  Ver -- no --> E409[409 CART_VERSION_CONFLICT]
  Ver -- yes --> Rules[Intersect diet + union allergens + min explicitBudget]
  Rules --> Load[Load authoritative dish and restaurant]
  Load --> Safety{City, open, diet, allergens ok?}
  Safety -- no --> E422[422 or 404 safety error]
  Safety -- yes --> Rest{Single-restaurant ok?}
  Rest -- no --> ERest[409 CART_RESTAURANT_CONFLICT]
  Rest -- yes --> Qty{Quantity in 1..50?}
  Qty -- no --> E400[400 INVALID_QUANTITY]
  Qty -- yes --> Budget{Total <= explicitBudget?}
  Budget -- no --> EB[422 EXPLICIT_BUDGET_EXCEEDED]
  Budget -- yes --> Save[Persist items + cart version + 1]
```

- **Dietary guardrails**: reuses `compatible()` from `packages/commerce/src/policy.ts`. `veg` allows `veg`; `jain` allows `veg && jain_friendly`; `eggetarian` allows `veg | egg`; `nonveg` allows all.
- **Allergen guardrails**: reuses shared alias normalization (`peanuts`/`groundnut(s)` → `peanut`, `milk` → `dairy`, `eggs` → `egg`, `tree_nuts` → `tree_nut`). Any unknown dish allergen metadata fails closed when exclusions exist. No disclaimer guarantees real-world kitchen allergen safety.
- **Session-scoped narrowing restrictions**: optional `excludeAllergens` and `diet` on add/replace requests persist on `carts` (`extra_allergens`, `extra_diet`), narrowing eligibility across future operations without mutating the user's permanent profile or silently dropping restrictions on clear.
- **Single-restaurant policy**: adding or replacing with a dish from a different restaurant returns HTTP `409 CART_RESTAURANT_CONFLICT` with safe `details` (`currentRestaurantId`, `requestedRestaurantId`, `requestedRestaurantName`), preserving the existing cart.
- **Atomic replacement**: executes in a single locked transaction. Validates original presence, requested quantity `<= existing`, replacement eligibility, single-restaurant rule, merging if the replacement already exists, and explicit budget before writing. Replacing a dish with itself is a validated no-op unless active restrictions tightened.

## Pricing, ETA, and budgets

Reuses `distance()`, `estimate()`, and `price()` from `packages/commerce/src/policy.ts` with checked integer-safe INR arithmetic:

- `item.subtotal = dish.price * item.quantity`
- `subtotal = sum(item.subtotal)`
- `deliveryFee` is applied **once** per restaurant cart (default baseline ₹0/km; configurable via `Policy.feePerStartedKm`).
- `total = subtotal + deliveryFee`
- **Concurrent kitchen ETA assumption**: `etaMinutes = max(item.prepMinutes for items in cart) + ceil(distanceKm / speedKmh * 60)`. Travel time is added once, never multiplied by item count.
- **Default budget**: soft preference from `profile.budget`. Exceeding it sets `exceedsDefaultBudget: true` and appends a `DEFAULT_BUDGET_EXCEEDED` warning without blocking group orders.
- **Explicit order budget**: persisted on `carts.explicit_budget` when `maxTotal` is provided. Treated as a hard cap on the full cart total (including delivery fee). Subsequent requests cannot silently raise it (`Math.min(existing, requested)`).
- **High-value threshold**: `requiresHighValueApproval` is `true` strictly when `total > 2000` (₹2,000 → `false`, ₹2,001 → `true`). See [approval requirements](CHECKOUT.md).

## Versioning, concurrency, and idempotency

- New carts start at `version = 0`. Every material mutation (`add`, `set` with changed quantity, `remove`, `replace`, `clear` non-empty, restriction tightening) increments `version` by exactly `1`.
- Reads, failed mutations, no-op quantity updates, self-replacement with no restriction change, and clearing an already empty cart leave `version` unchanged.
- Reads and mutations take profile lock 1 before cart lock 2 and reload profile data under those locks. All mutations run inside a PostgreSQL transaction scoped by `set_config('twiggy.owner', $owner, true)` and serialized per user with `pg_advisory_xact_lock(hashtextextended($owner, 2))` (distinct from auth's `0` and profile's `1`), plus unique constraints on `carts.user_id` and `cart_items(cart_id, dish_id)`, and up to 3 retries on transient serialization/deadlock errors (`P2034`, `40001`, `40P01`).
- Optional `expectedVersion` provides optimistic concurrency control and rejects stale writes with HTTP `409 CART_VERSION_CONFLICT`.
- Optional `Idempotency-Key` applies to all five cart writes. Exact retries return the original response before version checks. Reuse with different inputs returns 409. Without a key, repeat ADD only with its original expectedVersion to avoid incrementing twice.

## Stale items and profile changes

Because `cart_items` are read separately from city-scoped RLS catalogue tables (`local_restaurants` and `local_dishes`), a profile city change, diet tightening, new allergy, or closed restaurant never crashes `GET /api/cart` or silently deletes items. Incompatible items are returned with `eligible: false`, structured `reasons`, and `warnings`, forcing `checkoutEligible: false`. Quantity increases on prohibited items are rejected; users can always remove incompatible/hidden items or clear their cart.

## Error codes

| Code | HTTP | Meaning |
| --- | ---: | --- |
| `INVALID_QUANTITY` | 400 | Non-integer, zero, negative, fractional, excessive (`> 50`), or over-existing replacement quantity |
| `UNSUPPORTED_ALLERGEN` | 400 | Unrecognized allergen exclusion |
| `INVALID_CART_REQUEST` | 400 | Malformed ID, unknown/unauthorized body field, or conflicting query/body `expectedVersion` |
| `UNAUTHORIZED` | 401 | Missing, invalid, expired, or revoked credentials |
| `DISH_NOT_FOUND` | 404 | Dish ID does not exist or is inaccessible under current city RLS |
| `CART_ITEM_NOT_FOUND` | 404 | Dish is not present in the caller's cart |
| `CART_RESTAURANT_CONFLICT` | 409 | Dish belongs to a different restaurant than the active cart |
| `CART_VERSION_CONFLICT` | 409 | Provided `expectedVersion` does not match current cart version |
| `DIET_RESTRICTED` | 422 | Dish violates effective dietary restrictions |
| `ALLERGEN_CONFLICT` | 422 | Dish contains a prohibited allergen or unknown allergen metadata |
| `RESTAURANT_CLOSED` | 422 | Restaurant is marked closed (`is_open = false`) |
| `EXPLICIT_BUDGET_EXCEEDED` | 422 | Proposed cart total (including delivery fee) exceeds active explicit order budget |
| `LOCATION_UNAVAILABLE` | 422 | Missing/invalid delivery location or city mismatch |
| `PROFILE_INCOMPLETE` | 422 | Profile missing required city, address, or diet |
| `CART_ITEM_UNAVAILABLE` | 422 | Item metadata unavailable or hidden under current city RLS |

## Phase 5B boundary

`checkoutEligible` indicates **only** that the current cart snapshot is eligible to proceed to **checkout preview**. It must **never** be interpreted as authorization to place an order.

Phase 5B applies the following safeguards:

- Expiring confirmation IDs.
- Single-use confirmations consumed atomically.
- Cart-version binding to `(user_id, cart.id, cart.version)`.
- Independent profile and delivery address revalidation inside the placement transaction.
- Mandatory separate additional approval strictly above INR 2,000 (not triggered at INR 2,000).
- Durable `Idempotency-Key` storage and replay protection (`K21`).
- Transactional order placement snapshotting historical prices and delivery address.
- Concurrent duplicate-order prevention.
- Independent server-side authorization (never trusting model booleans or client flags).

The original Phase 5A routes create no orders. Stale removals remain possible. Additions, increases and replacements check every resulting line. Only successful placement clears temporary restrictions and the explicit cap. Permanent profile preferences persist.

## MCP edits and snapshot fields · P6B1-001

[add_to_cart](MCP.md#edits-for-multi-turn-clients) maps five actions onto the existing locked services. The adapter passes idempotencyKey separately, like the REST header. Use the same parsed request, owner, action and key for replay. Different actions have independent key namespaces. When an edit could have committed, check view_cart or use an exact keyed retry.

New cart responses, including REST and durable snapshots, add effectiveDiet and excludedAllergens from the transaction's profile and narrowed rules. Both are optional on historical replay JSON. These values describe that snapshot and do not alter the stored profile. A replay after a profile change can describe older eligibility. Re-read before the next decision. MCP removes internal cart IDs, free-text hours and warning messages, retaining warning codes and any affected dish ID. Stale rows may have null fields. A missing price is unknown. checkoutEligible only allows a preview request. `P6B1-002` confirmed `cartOutput` inherits the optional replay fields cleanly and verified `DEC-046` preview-only semantics across both SDK and Inspector v2.20.0 CLI checks.

## Cart after MCP checkout · P6B2A-001

Pass the last observed version to preview_order as expectedVersion if available. Empty carts fail with EMPTY_CART. A successful preview leaves version, restrictions and items intact. A later edit that advances the version makes the preview stale, even if quantities are subsequently restored. A new preview replaces any earlier pending one. Placement uses the stored version and exact snapshot independently of the caller. Successful purchase increments once and clears the bought lines and temporary restrictions. Replaying that purchase with its original key returns the earlier receipt without touching today's cart. See [checkout](MCP.md#checkout-over-mcp).

## Multi-turn agent cart integration · Phases 7B / 7C (`P7B-001`)

`POST /api/agent/chat` and `/api/agent/chat/stream` use `add_to_cart` and `view_cart` exclusively over MCP, emit `cart_updated` events, track `lastCartVersion` in conversation context, and automatically invalidate any pending `pendingCheckout` + `ConfirmationVault` entry whenever `add_to_cart` mutates the cart. Live Scenarios B–D verified `"Pehla wala cart mein add kar do, budget strictly 300 maxTotal."` → `Cart v1, INR 272`, `"Make it two."` → `EXPLICIT_BUDGET_EXCEEDED`, `"Show my cart."` → unchanged `Cart v1, INR 272`. See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md).
