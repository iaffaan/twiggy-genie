# Authentication and profiles

## Browser session

Run `npm.cmd run dev`. Use localhost for both services. Set WEB_ORIGIN on Express and NEXT_PUBLIC_API_URL on Next if changing ports. Deploy on the same site over HTTPS. Root .env supplies SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and RUNTIME_DATABASE_URL to the server. Shell variables take priority. Keep DATABASE_URL and DIRECT_URL for maintenance. No Supabase secret, service role or public frontend Auth settings are needed.

```mermaid
sequenceDiagram
  participant W as Next browser
  participant E as Express
  participant S as Supabase Auth
  participant P as PostgreSQL
  W->>E: Signup with email and password
  E->>S: signUp with login redirect
  E-->>W: 202 confirmation required
  Note over W,S: Confirm by email then sign in
  W->>E: Login
  E->>S: signInWithPassword then getUser
  E->>P: Find or create registered owner and profile
  E-->>W: Identity and HttpOnly cookies
  W->>E: GET profile
  E->>S: getUser on access token
  E->>P: Read owned profile and address
  E-->>W: Validated profile
  opt Profile returns 401
    W->>E: POST refresh once
    E->>S: refreshSession and getUser
    E-->>W: Replace cookies or reject
    W->>E: Retry once after success
  end
```

The server creates a fresh official JS client per operation without persistent SDK storage. [Signup](https://supabase.com/docs/reference/javascript/auth-signup) uses PKCE and requests the web login redirect. Confirmation verifies the mailbox. We require a separate password login after confirmation and do not exchange the redirect code. Keep the login URL on the project's redirect allowlist. Existing accounts can receive the same generic confirmation message. An unconfirmed login returns 403. Signups require 8–256 password characters. Never share email links.

The server calls [getUser](https://supabase.com/docs/reference/javascript/auth-getuser) with the supplied access token and requires a confirmed email, a non-anonymous account and a UUID. A transaction lock serializes initial profile creation per verified subject. The browser stores host-only Strict HttpOnly cookies, Secure in production or with HTTPS origin. tg_access lasts the provider TTL on /api and tg_refresh lasts up to 30 days on /api/auth. [Session validity](https://supabase.com/docs/guides/auth/sessions) also depends on Supabase. Concurrent profile failures in one tab share a refresh. Separate tabs can race. Expired refresh requires login again.

[Local logout](https://supabase.com/docs/guides/auth/signout) clears cookies and requests revocation of the current session with the user's access token, renewing if required. Other sessions remain valid. A copied access JWT may work until expiry. A failed remote request cannot guarantee revocation.

## HTTP contract

Send JSON and the exact WEB_ORIGIN for browser writes. Include credentials for cross-port requests. A foreign Origin is rejected. Non-browser bearer requests can omit Origin. Explicit Authorization always has priority. Responses under the identity router use no-store. Per-process IP limits are 30 requests per minute across /api/auth and 120 per minute on issuance. Use shared counters and review trusted proxies before scaling.

| Method and path | Input | Success |
| --- | --- | --- |
| POST /api/auth/signup | email and password | 202 `{"status":"confirmation_required"}` or 200 identity with session |
| POST /api/auth/login | email and password | 200 identity and cookies |
| POST /api/auth/refresh | refresh cookie | 200 identity and rotated cookies |
| GET /api/auth/me | access cookie or bearer | 200 `{"id":"<application UUID>","kind":"registered"}` or evaluation |
| GET /api/profile | same | 200 identity with displayName, city, diet, allergens, budget, address and complete |
| PATCH /api/profile | nonempty subset of editable fields, e.g. `{"budget":625,"diet":"jain"}` | 200 updated profile |
| POST /api/auth/logout | cookies or bearer | 204 |
| POST /api/eval/token | public profile below | 200 token only |

Errors use `{"error":{"code":"UNAUTHORIZED","message":"Sign in again or provide a valid bearer token."}}` for missing or invalid protected credentials. Other statuses include 400 input errors, 403 forbidden, 404 missing route, 413 oversized JSON, 429 throttling and 500 sanitized internal failures. Check origin, cookie paths, email confirmation, API availability and restricted role before retrying. Never print headers or provider responses.

## Evaluation lifecycle

```mermaid
flowchart LR
  Input[Strict evaluation profile] --> Mint[New UUID and random bearer]
  Mint --> Tx[Atomic user, profile, location and digest insert]
  Tx --> Reply[Return token once]
  Reply --> Bearer[Bearer request]
  Bearer --> Check[Match digest and check token and user]
  Check -->|active| Owner[Typed owner]
  Check -->|expired or revoked| Reject[401]
  Owner --> Logout[Revoke on logout]
```

Example POST body `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`. Response shape `{"token":"<opaque value>"}`. Keep the value in memory. Supply Authorization with the Bearer scheme on each request. No shared secret or signup required. Each request issues a distinct tg_eval_ value with 32 random bytes encoded as base64url. Only a unique SHA-256 digest is stored. A collision aborts the transaction. Both identity and reusable token expire after 24 hours. Logout records revocation immediately. Expiry does not delete rows. Retention and cleanup require separate review. The MCP endpoint uses evaluationIdentity for bearer-only access on each exchange. See the Phase 6A adapter below.

An omitted budget defaults to INR 500 for the 39 incomplete fixtures. All intents omit coordinates. Version 1 locations in apps/server/src/auth/tokens.ts group restaurants.json by city, sum each axis in source order, divide by the city's 20 records and round to six decimals. A city change recomputes this simulated point with null label and street. It represents a reference for future ETA tests, never a customer address.

## Profile rules

Registered users can supply displayName, city, diet, allergens, budget and one full default address such as `{"label":"Home","text":"Example delivery point","lat":12.97,"lng":77.59}`. City must be set first or concurrently. Replace the address when changing an existing delivery city. Coordinates are decimal degrees within ±90 and ±180. The server validates ranges without geocoding. Completion requires name, city, diet, budget and address for registered users. Evaluation users cannot replace simulated addresses. The server rejects ownership and status fields.

Cities are Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Budget is integral INR 1–1,000,000. Allergens support dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Normalize case, spaces, hyphens, peanuts and groundnut(s), milk, eggs and tree nuts. Deduplicate after normalization. Unknowns reject the whole input. Use an empty list only when appropriate.

| Preference | Intended compatible catalogue items in later commerce work |
| --- | --- |
| veg | veg |
| jain | veg with jain_friendly true |
| eggetarian | veg or egg |
| nonveg | veg, egg or nonveg |

## Database trust boundary

See [database provisioning](DATABASE.md) and [live checks](TESTING.md). Express derives the application UUID from verification, checks active state and expiration and constrains queries by that owner. Prisma uses the restricted login. Each transaction sets only the relevant subject, owner or digest with parameterized [transaction-local settings](https://www.postgresql.org/docs/current/sql-set.html). RLS checks these against row keys. Prisma has no automatic Auth identity. A party controlling arbitrary SQL as the runtime login could set those values. Protect this credential and continue enforcing application ownership.

## Phase 6A · evaluation-only MCP adapter

REST and [MCP](MCP.md) share evaluationIdentity and the same hashed token lookup, expiry, revocation, active owner and RLS context. MCP requires one Authorization bearer on every protected exchange. A cookie, query parameter, registered JWT or session identifier cannot substitute. REST retains its existing registered session and origin rules. Future registered MCP clients require a separate intended-use, audience, issuer, scope and expiry review. The organizer bearer flow does not advertise OAuth.

## Phase 6B-2C · high-value reauthentication boundary

`GET /api/orders/approvals/pending`, `POST /api/orders/approvals/approve`, and `POST /api/orders/approvals/reject` accept registered cookie sessions only (exact `WEB_ORIGIN` on writes, shared `10/min` rate limiter, `Cache-Control: no-store`). Evaluation bearer tokens are refused (`403 REAUTHENTICATION_REQUIRED`) because opaque evaluation bearers lack an independently anchored human identity (`DEC-086`, `DEC-087`). Owner-verified end-to-end with a registered Supabase account at `P6B2C-002`.

## Phase 7A · server-side MCP delegation (`DEC-090`–`DEC-092`)

Implemented in [`apps/server/src/auth/delegation.ts`](../apps/server/src/auth/delegation.ts) and wired into [`auth/routes.ts`](../apps/server/src/auth/routes.ts) (`mcpPrincipal`, `delegationIdentity`) and [`mcp/http.ts`](../apps/server/src/mcp/http.ts). Registered users retain their genuine application UUID, profile, address, cart, and order history via short-lived (default `300s`, bounded `30–600s`), opaque (`tg_del_`), SHA-256-hashed, audience-scoped (`mcp:twiggy`), scoped (`["mcp:tools"]`), revocable server-held delegation credentials. Never mints evaluation identities for registered users, never exposes tokens to Gemini or the browser, rejects `tg_del_` on all REST endpoints (`401`, including `/api/profile`, `/api/cart`, `/api/agent/chat`, and `/api/orders/approvals/*`), revokes immediately after each chat turn, and best-effort revokes active tokens on registered logout (`revokeAllForUser`). Raw Supabase JWTs and cookies remain rejected (`401`) on `/mcp`. Additive migration `20261225000100_mcp_delegations` is **deployed and checksum-verified** (`8/8` matching LF checksums).

Conversation CRUD (`POST/GET/DELETE /api/agent/conversations`) and streaming (`POST /api/agent/chat/stream`) reuse `authenticate(services, true)` with identical origin/CSRF controls, enforcing `userId === owner` isolation for both `registered` and `evaluation` identities (`404` for foreign/unknown conversation IDs).
