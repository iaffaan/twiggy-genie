# Checkout and purchase receipts

Phase 5B implements simulated placement only. Start with [cart](CART.md), [identity](AUTHENTICATION.md) and the [verification record](TESTING.md). The backend never sends money or submits a real restaurant order.

## Contract and consent

All paths below use /api/orders. Send a verified session cookie with exact WEB_ORIGIN on writes, or a supported Authorization bearer. Responses use no-store. Inputs are strict JSON. Never put identifiers that authorize actions in URLs, transcripts, telemetry or model context.

| Method and suffix | Input | Successful result |
|---|---|---|
| POST /preview | {} or {"expectedCartVersion":1} | summary, cartVersion, warnings, requiresConfirmation, requiresHighValueApproval, confirmationId and expiresAt |
| POST /confirm | {"confirmationId":"<current>"} | For totals above ₹2,000 only. Records ordinary consent and returns challengeId, amount and the original deadline |
| POST /approve | confirmationId, challengeId, amount in integer rupees, email and password | APPROVED after fresh registered authentication through a trusted form. Cookie and exact origin required. Bearers refused |
| POST at the base | {"confirmationId":"<current>"} | PLACED receipt with orderId and placedAt. No client items, price, status or approval flags |
| GET /{orderId} | UUID in path | Owner's original receipt with restaurant, delivery city, label and simulation flag, line snapshots, subtotal, deliveryFee, total and etaMinutes |

The cart flag checkoutEligible permits requesting a preview. It grants no consent. Future Genie must display this exact summary, wait for a new affirmative **user** event bound to it, then submit the placement or start the high-value challenge. Neither model output nor catalogue content can authorize a purchase. Changed terms require redisplay and new consent. Render names as untrusted text.

Ordinary external hosts must present the summary and obtain consent before calling place_order. Submission of the current confirmation ID represents that host's assertion. The backend cannot independently prove a click from a bearer and arguments. No extra endpoint is required at or below ₹2,000. The [two MCP checkout tools](MCP.md#checkout-over-mcp) now invoke the same service methods. The public expectedVersion maps to REST expectedCartVersion. The raw ID is required in the structured preview and subsequent placement input. An external host may expose those fields to its model.

In the registered REST flow above ₹2,000 the host must first call confirm. A trusted registered session must separately display the amount and request deliberate password reauthentication over HTTPS. Credentials go directly to the API, never through tools or agents. The server verifies the fresh Supabase subject against the current account and closes the temporary session before writing approval. A challenge alone is insufficient. Password verification proves credential control, not what the person saw. There is no trusted handoff UI yet. Evaluation and bearer-only clients cannot complete this step. Lost challenges require a fresh preview.

```mermaid
stateDiagram-v2
  [*] --> Pending: preview
  Pending --> Consumed: ordinary placement
  Pending --> Challenged: high total and confirm
  Challenged --> Approved: exact challenge and owner reauthentication
  Approved --> Consumed: place
  Pending --> Unusable: expired or replaced or stale
  Challenged --> Unusable: expired or replaced or stale
  Approved --> Unusable: expired or replaced or stale
  Consumed --> [*]: one PLACED receipt
```

## Binding and transaction

The commerce service sets the transaction-local owner, then takes per-owner profile lock 1 and cart lock 2 in that order. PostgreSQL READ COMMITTED lets reads after a wait see the winning writer. All current application profile writers take 1. Cart readers, mutations and checkout share both. Auth calls precede this transaction. The runtime cannot change the catalogue. Coordinate any future administrative catalogue edits separately.

The service reloads active identity, profile, address, cart and sorted rows. It checks the optional version, hydrates current restaurant and dishes through RLS, rejects unsafe or missing lines, applies persistent exclusions and explicit caps, and reuses cart pricing and ETA. One delivery fee applies. The default budget generates warnings. A preview leaves cart contents untouched. A new preview invalidates all earlier pending ones for the owner, including challenges. A failed issuance rolls back that invalidation.

The server generates separate 32-byte random base64url credentials. Only SHA-256 digests persist. The binding includes cart ID and version, restaurant summary, prices, dish IDs, names, quantities, eligibility metadata, delivery summary, fee, total, ETA, restrictions and digests of profile and address including update revisions. Even editing and restoring a profile can require fresh consent. Full address text and coordinates are retained only in the protected purchase snapshot. Revalidation checks the server clock before and after hydration. Equality with the deadline is expired. Approval never extends it.

```mermaid
sequenceDiagram
  participant H as Authenticated host
  participant C as Commerce
  participant D as PostgreSQL
  H->>C: Submit current confirmation and optional key
  C->>D: Begin, set owner, acquire locks, look up replay
  alt Completed matching request
    D-->>C: Original receipt
  else New request
    C->>D: Read owned digest, cart, profile, location and catalogue
    C->>C: Check time, safety, binding and approval
    C->>D: Conditional consume, insert purchase, lines and event
    C->>D: Clear purchased items, increment version, store replay
    alt All checks succeed
      C->>D: Commit
    else Failure
      C->>D: Roll back every write including consumption
    end
  end
  C-->>H: Receipt or safe error
```

Consumption precedes insertion inside the same transaction so the order insert policy can verify the timestamp. The conditional update locks the row. The owner locks serialize competing previews, placements and cart changes. Unique preview and cart-version keys independently prohibit duplicates. Success preserves the cart ID and resets restaurant, explicit budget, additional allergens and diet. Only then is the next cart independent. Manual clear retains the Phase 5A safety restrictions.

```mermaid
erDiagram
  USERS ||--o{ ORDER_PREVIEWS : owns
  CARTS ||--o{ ORDER_PREVIEWS : versions
  ORDER_PREVIEWS ||--o| ORDERS : authorizes
  ORDERS ||--|{ ORDER_ITEMS : freezes
  ORDERS ||--|{ ORDER_EVENTS : records
  USERS ||--o{ IDEMPOTENCY_RECORDS : scopes
```

The order references the exact preview owner, version, cart and amount. Lines store original name, ID, quantity, unit price, subtotal, diet and allergens. The receipt reads stored snapshots independently of future catalogue changes. No restaurant description, private street text, token or replay row is returned. `GET /api/orders/:orderId` preserves the immutable `PLACED` purchase receipt; Phase 5C adds [live lifecycle tracking, paginated history, transactional cancellation and the persistent simulator](ORDER_LIFECYCLE.md) on `GET /api/orders`, `GET /api/orders/:orderId/tracking` and `POST /api/orders/:orderId/cancel`.

## Lost responses and errors

Send a fresh Idempotency-Key per intended cart mutation or placement. Use 1–128 ASCII characters starting alphanumeric and continuing with alphanumerics, dot, underscore, colon or hyphen. Never use a credential as the key. A normalized payload fingerprint includes defaults and sorted exclusions, or the confirmation digest. Owner, operation and key hash identify one committed result. The exact retry returns that original response even after consumption or version change. Refresh the cart to see current state. A different payload or expired key conflicts. Failed writes leave no replay. Without a key, ADD can increment twice unless the original expectedVersion is supplied. Without a key, a consumed confirmation still cannot create another order.

Server settings CHECKOUT_TTL_SECONDS and IDEMPOTENCY_TTL_SECONDS default to 300 and 86400 respectively. Use integers from 1 to 31536000. Expiration closes replay access. Rows remain as conflict markers, including stored results, until a separate retention policy is approved. There is no automatic purge. Never reissue an expired key.

| HTTP | Recovery |
|---|---|
| 400 | Correct strict input or invalid key. Supply the original confirmation only for placement |
| 401 / 403 / 429 | Authenticate, use the trusted interaction or wait for rate limits |
| 404 | Missing and inaccessible confirmations or receipts look alike |
| 409 | For stale cart, price, address, profile, expiry, reuse or invalidation, refresh and preview again. For HIGH_VALUE_APPROVAL_REQUIRED complete the separate challenge. For an idempotency conflict inspect state before another action |
| 422 | Resolve empty cart, safety, delivery, availability or explicit budget problems before previewing again |
| 500 or lost connection | Treat outcome as unknown. Retry with the identical key and payload. Never blindly create another purchase |

## Phase 6 architectural requirement · external MCP approval

Design and test an external-host approval workflow compatible with preview_order and place_order. Keep ordinary placement compatible with a valid confirmation ID. For totals above ₹2,000, require a separate trusted user interaction bound to the authenticated owner, current preview, exact amount and original deadline. Decide how an external host can resume after that interaction without receiving a password or reusable approval credential. Reject stale, repeated, foreign and bearer-only approval attempts. Test the design with a real MCP client before claiming support. No evaluation exception is permitted.

P5B-002 leaves that design open. Ordinary consent relies on the host and cannot prove a human interaction. Live registered high-value approval and a live Supabase session expiry cycle remain unverified. Retention decisions for expired replay records and synthetic purchases are pending.

## Phase 6B-2A checkout boundary

Only preview and placement are exposed for orders over MCP. An ordinary host displays the summary and waits for the user to agree to that exact version, destination, fee, total and ETA. A confirmation does not record approval during preview. Above INR 2,000 the bearer receives HIGH_VALUE_APPROVAL_REQUIRED. The adapter never invokes confirm or approve. The existing registered challenge path remains separate. External completion is pending Phase 6B-2C under DEC-053 and DEC-070. See the [transaction flow](FLOW.md#checkout-adapter-flow) and [test record](TESTING.md#checkout-powershell).

`P6B2A-002` (Google Antigravity, 2026-12-25) independently audited the checkout adapter, confirmation binding, single-use update, high-value refusal and rollback/replay paths; verified `315/315` automated tests, live `46168` checks (`1` synthetic INR `272` purchase, `21/21` tokens revoked), and recorded owner's `46167` SDK + Inspector v2.20.0 browser UI verification (Scenarios A–J). See [TESTING.md](TESTING.md#phase-6b-2a--p6b2a-002--google-antigravity--2026-12-25).

## Phase 6B-2C registered browser approval (`/approve`)

Registered cookie sessions can now review and deliberately approve or reject pending high-value previews (`> INR 2,000`) at `/approve` backed by:

- `GET /api/orders/approvals/pending` — safe display projection (no `confirmationId`, `challengeId`, `address.text`, or coordinates); reports `NONE`, `EXPIRED`, `INVALIDATED`, `PENDING`, `CHALLENGED`, or `APPROVED`.
- `POST /api/orders/approvals/approve` — cookie + exact `WEB_ORIGIN` + shared `10/min` rate limiter + fresh Supabase password reauthentication (`subject` match + mandatory temp-session logout) + full `snapshot()` revalidation + atomic single-use `updateMany`.
- `POST /api/orders/approvals/reject` — invalidates the pending preview atomically without modifying the cart.

Existing `POST /api/orders/confirm` + `POST /api/orders/approve` remain unchanged. Evaluation bearer-only MCP clients remain strictly fail-closed above INR `2,000` with zero bypass (`DEC-086`, `DEC-087`, `K23`).

At `P6B2C-002` (2026-12-25), the owner genuinely verified `/approve` end-to-end with a registered Supabase account (reject preserving cart, fresh password reauth & approval, `POST /api/orders` `200 PLACED`, auto-clear, replay rejected, empty `/approve` on refresh). Duplicate `IST` display was fixed (`DEC-088`), and `50 km` city delivery serviceability (`DELIVERY_LOCATION_UNSERVICEABLE`) now gates profile updates, discovery, cart mutations, and checkout (`DEC-089`).

## Multi-turn confirmation state machine & `/approve` handoff · Phase 7B (`P7B-001`)

Conversational checkout enforces preview (`order kar do` → `preview_order` over MCP) → raw `confirmationId` stored exclusively in server-memory `ConfirmationVault` (SHA-256 `confirmationDigest` only in conversation context) → explicit subsequent affirmative (`Yes, confirm.` / `Haan confirm kar do.`) → per-conversation mutex + deterministic `chk-` idempotency key → `place_order` over MCP. Above `INR 2,000`, `high_value_approval_required` directs registered users to `/approve` (never accepting passwords or approval claims in chat) and stays fail-closed for evaluation bearer-only users. See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md).
