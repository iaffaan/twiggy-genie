# Twiggy Genie MCP · Phase 6B-2A

MCP (Model Context Protocol) gives a host a standard way to discover server capabilities and call typed tools. This endpoint advertises exactly **search_restaurants, get_menu, add_to_cart, view_cart, preview_order and place_order**. See [discovery and carts](#phase-6b-1-operator-contract) and [checkout](#checkout-over-mcp). Tracking and cancellation over MCP remain pending. No debug or administrative tools. No deployment or OAuth authorization server is included.

## Implementation and sources

The [official TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) now uses split stable v2 packages. Registry metadata at selection showed [server 2.6.0](https://www.npmjs.com/package/@modelcontextprotocol/server/v/2.6.0), [Node adapter 2.1.3](https://www.npmjs.com/package/@modelcontextprotocol/node/v/2.1.3) and [client 2.6.0](https://www.npmjs.com/package/@modelcontextprotocol/client/v/2.6.0). All require Node >=20, the adapter peers with server ^2.6.0, and server/client depend on Zod ^4.2.0. Local Node 22.23.2, Zod 4.6.7, TypeScript 6.0.3 with Node types, ESM NodeNext and Express 5.3.0 are compatible. The client is a root development dependency. The existing Express app supplies its own middleware. The installer added 11 packages including transitives to the single root lockfile, with no existing version changes.

Use the [SDK serving guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/http), [2026 Streamable HTTP specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), [2025 transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [March batching rules](https://modelcontextprotocol.io/specification/2025-03-26/basic) and [security guidance](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices). The monolithic v1 SDK would require separate work for the modern envelope. Stateful subscriptions and old HTTP+SSE endpoints are unnecessary here.

## Transport contract

Express mounts `/mcp` on its existing listener, normally `http://localhost:4000/mcp`. A future public deployment must use HTTPS. Each exchange creates an SDK handler and fresh server. The SDK classifies the protocol, negotiates, dispatches and closes exchanges. No session ID, shared owner state, server-initiated stream or cross-request initialization record exists. Every message must authenticate independently. Clients should complete their era's handshake even though the stateless server cannot check prior exchanges.

- **2025-03-26, 2025-06-18, 2025-11-25** use initialize, then notifications/initialized, then tools/list. An unsupported version proposed inside initialize receives the supported fallback. An unsupported protocol header fails. The client must check compatibility. March batches are bounded to eight messages. Missing version headers use SDK legacy compatibility. Later versions require one message. Responses can be request-scoped SSE frames. No separate SSE endpoint is needed.
- **2026-07-28** uses server/discover and per-request metadata. Let the official client in auto mode generate protocol version, method and applicable name headers and matching body metadata. JSON replies are normal. Metadata is untrusted protocol data. It cannot identify a user.
- Send POST with Content-Type application/json and Accept listing both application/json and text/event-stream. Accepted notifications return 202 with an empty body. Authenticated GET, DELETE and other unsupported verbs return 405. OPTIONS handles browser preflight only. These streams are unrelated to chat or future live tracking.

### Example exchange

First POST `/api/eval/token` with `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}`. Expect only `{"token":"<opaque bearer>"}`. Keep the value in memory. A legacy client sends the following request.

```http
POST /mcp HTTP/1.1
Host: localhost:4000
Authorization: Bearer <temporary bearer>
Content-Type: application/json
Accept: application/json, text/event-stream

{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"owner-check","version":"1.0"}}}
```

Repeat the authorization and media headers and add `MCP-Protocol-Version: 2025-11-25` on subsequent POSTs. Send `{"jsonrpc":"2.0","method":"notifications/initialized"}` followed in a separate request by `{"jsonrpc":"2.0","id":2,"method":"tools/list"}`. Expect the six names above. Revoke through authenticated POST `/api/auth/logout`.

## Authentication and trust boundaries

Only the existing hashed, expiring, revocable evaluation bearer is accepted. The server resolves an active identity via [evaluationIdentity](../apps/server/src/auth/routes.ts) and [store.evaluation](../apps/server/src/auth/store.ts). No cookie fallback, query credentials, JWT login, client identity, tool argument or session ID can confer authority. An isolated server closure receives a frozen identity and authentication kind, server-generated request ID, cancellation signal and lazy profile reader. The SDK request loses authorization and cookie headers. Future registered Genie clients require a reviewed delegation flow validating issuer, audience for this resource, expiry, subject, scopes and intended use. The hackathon bearer contract does not implement full [MCP OAuth authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization). Registered browser REST authentication remains separate.

Exact Host defaults are localhost, 127.0.0.1 and [::1] on the actual port. Set MCP_ALLOWED_HOSTS to comma-separated authorities for a trusted TLS gateway preserving Host. Configure MCP_ALLOWED_ORIGINS with exact scheme/host/port origins, replacing WEB_ORIGIN for this endpoint. Neither wildcard nor null origins are allowed. Native clients can omit Origin. Forwarded headers are not trusted. A proxy deployment needs an explicit edge rate policy since a shared proxy appears as a single peer. Keep local verification on a trusted machine and avoid publishing the development listener.

The endpoint limits each peer to 240 requests per minute per process, 32 concurrent exchanges per app, a 45-second response deadline and 16 KiB uncompressed JSON. A disconnected caller aborts the context. A database operation already executing may run to its transaction timeout. Cart edits check cancellation before starting work. Supply a durable key for uncertain outcomes. No identity or profile cache. Keep logs to request metadata, never tokens, input, raw exceptions or approval evidence. The SDK diagnostic logger is disabled here.

| Failure | Server behavior |
| --- | --- |
| Host or Origin rejected, query present | 403 or 400 before dispatch |
| Missing, invalid, expired, disabled or revoked bearer | 401 with Bearer challenge |
| Excess peer traffic, active limit, deadline | 429, 503, 504 before headers or close a started stream |
| Invalid JSON, malformed RPC | 400 with -32700 or -32600 |
| Media type, Accept, size | 415, 406, 413 |
| Unsupported protocol or conflicting modern metadata | 400, SDK negotiation details |
| Unsupported method | -32601 inside legacy SSE or modern HTTP 404 JSON |
| Unregistered tool | SDK error, no execution |
| Unhandled authentication/storage error | Sanitized 500, no driver text |
| Tool validation or business rejection | SDK schema errors or isError with safe commerce code. Never return database details |

## Implemented tools and remaining order proposals

[createMcpServer](../apps/server/src/mcp/server.ts) reserves eight registry keys. [commerceTools](../apps/server/src/mcp/tools.ts) registers the first six with [checkoutTools](../apps/server/src/mcp/checkout.ts). The remaining two rows are proposals for Phase 6B-2B. Registrars must use SDK registerTool with strict Zod object input, structured output, reviewed text and accurate annotations. Use toolResult for a validated, public projection. Catch known CartError and SearchError in handlers with toolFailure. Checkout business failures use the same fixed message map and reviewed code list. Unexpected failures return INTERNAL_ERROR. Exclude raw restaurant descriptions, street addresses, credentials and internal evidence. Treat user strings as data. The fixture registrar exists only inside tests.

Every row requires the server-resolved owner. P means reload the current profile with context.loadProfile and fail closed if unavailable. I means supply the verified identity, letting the service check current state in its own transaction. Keys below are optional adapter inputs passed separately to existing replay-aware services. No internal REST calls or direct Prisma in tools.

| Exact name | Service and authority | Required and optional inputs | Expected public output | Effect and safeguards |
| --- | --- | --- | --- | --- |
| search_restaurants | P, catalogue() with discovery | None required. Optional cuisine, q, IDs, city, rating, price, maxTotal, spice, maxEta, maxDistance, diet, Jain, exclusions, availability, page, limit, sort | Restaurant items with matchingDishes, estimates and pagination | Read. Apply combined constraints to the same dish. q matches restaurant names or IDs. dishName filters before grouping. No confirmation or key |
| get_menu | P, catalogue() with menu and ID | restaurantId, optional dish filters and paging | Restaurant header, eligible dish projections and pagination | Read. Preserve profile restrictions, mark closed items unavailable. No confirmation or key |
| add_to_cart | P, createCartService() | Default add requires dishId. Optional quantity (default one), expectedVersion, diet, excludeAllergens, maxTotal, idempotencyKey. Additional action-specific fields below | Fresh cart, totals, version and warnings | Mutates. Enforce one restaurant, quantities and food safety. Use stable key per intended edit. No purchase consent |
| view_cart | P, getCart | None | Current items, live prices, fee, total, eligibility and warnings | Customer read, service can initialize an empty cart. No purchase consent or key |
| preview_order | I, checkout().preview | Optional expectedVersion | Summary, confirmationId, expiry, cart version and high-value flag | Writes expiring preview, invalidates prior preview. Show exact summary and wait. Repeating can invalidate an earlier ID |
| place_order | I, checkout().place | confirmationId, optional idempotencyKey | Frozen PLACED receipt, order ID, ETA, prices and timestamp | Mutates once. Explicit consent, freshness, revalidation and separate proof above INR 2,000. Replay same key on transport uncertainty |
| track_order | I, createOrderLifecycleService().trackOrder | orderId | Current status, chronological timeline, ETA, schedule, cancellation eligibility and public snapshots | Read via consistent owner snapshot. Foreign 404. No confirmation or key |
| cancel_order | I, cancelOrder | orderId, optional reason and key | Updated CANCELLED tracking history | Mutates. Require explicit cancellation intent. Only PLACED or ACCEPTED. Reuse key on retry, foreign 404, late conflict 409 |

For multi-turn cart edits keep one add_to_cart name. Use a strict action field defaulting to add (addItem), set (setItemQuantity with positive absolute quantity), remove (removeItem), replace (replaceItem with replacementDishId and optional quantity) or clear (clearCart). Resolve an ambiguous reference before mutation. Pass expectedVersion and one durable key per action. Use atomic replacement. A new edit requires a fresh preview. See the [action table](#edits-for-multi-turn-clients).

### DEC-053 · separate human approval above INR 2,000

Ordinary place_order asserts that the host presented the summary and obtained consent. A bearer plus model arguments cannot independently prove human action. Exactly INR 2,000 uses ordinary consent. Above that amount, preserve the existing refusal until a trusted flow passes integration tests.

Proposed flow for 6B-2C. Have the user pair the external client with a Twiggy-controlled session through a trusted browser before checkout. Bind an independent human authenticator to that same identity through out-of-band enrollment. Registered owners reauthenticate with the matching Supabase subject. A temporary evaluation owner needs a secure user-controlled pairing channel established independently of model-readable arguments, for example an owner-held passkey enrolled in a trusted device flow. A bare evaluation bearer cannot establish the second factor. Do not silently transfer a preview to another owner. A separate reviewed binding mechanism and possibly storage changes are prerequisites.

After preview and ordinary consent, an above-threshold attempt may initiate the existing confirm challenge. Return an interaction-required outcome pointing to a trusted HTTPS page with a short-lived opaque locator, or use a supported host URL interaction. The locator grants no authority. In that page verify the paired principal and fresh user presence, show the exact amount, cart and delivery summary and require explicit approval. Keep passwords, challenges and evidence outside tool arguments, model context and logs. Bind proof to owner, preview digest, version, amount, delivery, original expiry and one-use nonce. Use CSRF defenses and reject foreign, stale, changed, replayed or unpaired approvals.

Resume place_order using the same unexpired confirmation, rerun service checks and atomically consume authorization with placement. Denial, timeout or a changed cart requires fresh consent. Never trust a model Boolean, repeated call, or evaluator exception. Validate legitimate external completion, refusal, retries, stale state, wrong owner and concurrency with a real host before enabling this path. Phase 6B-2A implements the ordinary order tools. No external challenge or enrollment is available. Phase 6B-2C must review passkey registration, origin and relying-party binding, user verification, credential recovery, challenge replay and secure temporary-owner enrollment before enabling this flow.

## Independent local verification

From the repository root in PowerShell, use a current build and a free port. If 4000 already runs an older build, start this one on a separate port. The verification script connects only to loopback. Disable simulation in the test process to leave pending orders alone.

```powershell
npm.cmd run build
$env:PORT = '46161'
$env:SIMULATOR_ENABLED = 'false'
npm.cmd run start -w @twiggy/server
```

In another terminal at the root run the following.

```powershell
npm.cmd run test:mcp -- 46161
npm.cmd run test:mcp:commerce -- 46161
```

For an updated server already listening on 4000 use `npm.cmd run test:mcp`. Stop only the dedicated process with Ctrl+C. The script issues two temporary users, checks the contract, connects real SDK clients, compares separate authenticated owner IDs through /api/auth/me, exercises concurrent uncached discovery, revokes one token and verifies that the other survives. Finally it closes clients and attempts revocation of all issued credentials. A failure stage and nonzero exit indicate an unsuccessful run. Evaluation records persist. The first script creates no cart. The commerce check requires both source JSON files, creates two more identities, exercises both protocol modes, compares all matching IDs and menus, checks replay, rejection and isolation, clears both carts and revokes both tokens. It creates no orders. Cart, token and replay records persist. See [test results](TESTING.md).

For checkout use [the 46167 procedure](TESTING.md#checkout-powershell) and `npm.cmd run test:mcp:checkout -- 46167`. Each successful run creates one simulated purchase and two temporary users. It checks ordinary review and placement, cross-owner refusal, stale state, high-value denial, concurrent calls, keyed replay and cleanup. See [the script](../scripts/verify-mcp-checkout.mjs).

### Optional manual PowerShell handshake

This separate check creates one extra evaluation identity. Keep the session local without transcript, HTTP tracing or debug output.

```powershell
$base = 'http://127.0.0.1:46161'
$profile = @{diet='veg'; allergens=@('peanut'); city='Bengaluru'; budget=300} | ConvertTo-Json
$headers = $null
try {
  $issued = Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body $profile -MaximumRedirection 0
  $headers = @{Authorization="Bearer $($issued.token)"; Accept='application/json, text/event-stream'}
  $params = @{Uri="$base/mcp"; Method='Post'; Headers=$headers; ContentType='application/json'; UseBasicParsing=$true; MaximumRedirection=0}
  $hello = Invoke-WebRequest @params -Body '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"manual","version":"1"}}}'
  if ($hello.StatusCode -ne 200 -or $hello.Content -notmatch 'twiggy-genie') {throw 'Initialization failed'}
  $headers['MCP-Protocol-Version']='2025-11-25'
  $ack = Invoke-WebRequest @params -Body '{"jsonrpc":"2.0","method":"notifications/initialized"}'
  $listing = Invoke-WebRequest @params -Body '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
  if ($ack.StatusCode -ne 202 -or $listing.Content -notmatch '"name":"search_restaurants"') {throw 'Discovery failed'}
  Write-Output 'Handshake and discovery verified. Use test:mcp to validate all six names.'
} finally {
  if ($headers) {
    Invoke-RestMethod -Method Post -Uri "$base/api/auth/logout" -Headers $headers -MaximumRedirection 0 | Out-Null
  }
  Remove-Variable issued,headers,params -ErrorAction SilentlyContinue
}
```

### Inspector status and instructions

P6B2A-001 ran the **v2.20.0 CLI** against six tools on 46167. Both checkout tools passed strict discovery without a warning. Eight existing cart paths emitted nullable type warnings. See [the checkout evidence](TESTING.md#inspector-cli-separate-from-browser-evidence). The four-tool observations below are historical.

- **Official SDK v2 client (`@modelcontextprotocol/client@2.6.0`):** verified live in both `2025-11-25` and `2026-07-28` modes across Codex (`46163`/`46164`), owner (`46164`, including `test:mcp:commerce` ×2), and Antigravity (`46165`).
- **Official Inspector v1.0.9 CLI (`engines: >=22.7.5`, deprecated/EOL `2027-01-01`):** verified live by Codex (`46164`: 4 tools, strict schemas, `DIET_RESTRICTED`, clear, logout `204`) and earlier in `P6A-002` by Antigravity (`46162`).
- **Official Inspector v1.0.9 browser UI (Via Proxy, `http://localhost:46164/mcp`):** **verified by the project owner** (12 scenarios including all 4 tools, keyed replay, `EXPLICIT_BUDGET_EXCEEDED`, `ALLERGEN_CONFLICT`, `DIET_RESTRICTED`, `RESTAURANT_CLOSED`, and clear; see [TESTING.md](TESTING.md)). Note: manual Inspector token revocation is owner-controlled and separate from automated script cleanup.
- **Official Inspector v2.20.0 CLI (`engines: ^22.23.4 || ^24.22.1 || >=26.12.1`):** **verified by Antigravity** on `127.0.0.1:46166` (`SIMULATOR_ENABLED=false`) using an **isolated, SHA-256-verified Node.js `v22.24.0` scratch runtime** (global Node `v22.23.2` untouched; no engine bypass). Results: `UNAUTH` exit `3` (`auth_required`), `tools/list --strict` exit `0` (`add_to_cart,get_menu,search_restaurants,view_cart` + 1 non-blocking nullable `type: ["string","null"]` warning on `add_to_cart` `outputSchema.properties.restaurant.anyOf[0].properties.name` for Gemini OpenAPI-subset compatibility in Phase 7), `search_restaurants` (`D0618, D1815, D2114, D2421`), `get_menu` (`R085` → `D2114`, INR `272`, `19` min, spice `4`), `add_to_cart` (`v1`, INR `272`, `explicitBudget: 300`), `view_cart` (`v1`), `EXPLICIT_BUDGET_EXCEEDED` / `ALLERGEN_CONFLICT` / `DIET_RESTRICTED` (all exit `5` `tool_is_error`, `isError: true`, no `structuredContent`, matching `_meta.error` + JSON text), `clear` (`v2`, `itemCount: 0`, `explicitBudget: 300` retained), and logout HTTP `204`.
- **Official Inspector v2.20.0 browser UI:** **unverified** (`K29` remains open for v2 browser UI and public TLS).

#### Reproducible Inspector v2 launch (isolated Node `v22.24.0`, without modifying global Node.js)

Download the official `node-v22.24.0-win-x64.zip` from `https://nodejs.org/dist/v22.24.0/`, verify its SHA-256 against `SHASUMS256.txt`, extract to an isolated directory outside the repository, and run with a dedicated API (`SIMULATOR_ENABLED=false`):

```powershell
$isoNode = '<path-to>\node-v22.24.0-win-x64'
$env:PATH = "$isoNode;$env:PATH"
# CLI schema & discovery check (keep bearer in an isolated config JSON deleted after use)
& "$isoNode\npx.cmd" @modelcontextprotocol/inspector@2.20.0 --cli --config '<temp-config.json>' --server twiggy --method tools/list --strict
# Interactive browser UI
& "$isoNode\npx.cmd" @modelcontextprotocol/inspector@2.20.0 --web
```

In the web UI: select Streamable HTTP, enter `http://127.0.0.1:46164/mcp` (setting `MCP_ALLOWED_ORIGINS` only if connecting directly from the browser without proxy), supply a freshly issued temporary bearer in the private Authorization header field, inspect all 6 tools, run the [exact examples](#exact-examples), test `D0610` (`DIET_RESTRICTED`), clear with `{"action":"clear"}`, disconnect, remove credentials, and revoke the token via `POST /api/auth/logout`.

## Historical Phase 6B readiness notes · P6A-002

DEC-072 through DEC-075 address the first four tools. The following notes describe the earlier baseline.

- **Service reuse:** all 8 mapped tools map cleanly to existing `@twiggy/commerce` functions with zero REST loopback or direct Prisma queries.
- **Conflict details:** `toolFailure()` currently emits `error.code` only; Phase 6B should add an allowlisted projection of structured conflict metadata (e.g., `CART_RESTAURANT_CONFLICT` restaurant IDs/name, `CART_VERSION_CONFLICT` current version) without leaking raw messages.
- **Schema portability:** test `add_to_cart` discriminated action variants (`add`/`set`/`remove`/`replace`/`clear`) against real LLM/MCP clients, as some tool-calling subsets handle `default` inside `oneOf`/`anyOf` unions poorly.
- **Cancellation & replay:** check `context.signal.aborted` before starting mutations and pass durable `Idempotency-Key` values to replay-aware services.
- **External high-value approval (`DEC-053` / `DEC-070`):** resolve how automated bearer-only evaluators behave (must remain fail-closed with zero bypass), keep `confirmationId`/`challengeId` out of URLs/logs/model context, and review out-of-band pairing/passkey enrollment before implementing Phase 6B high-value placement.

## Phase 6A requirement traceability

| Brief section | Implementation or record | Verification evidence | Status |
| --- | --- | --- | --- |
| 1. Recovery | [Handoff](HANDOFF.md), previous decisions and source inventory | Clean P5C-002 parent f6a5e2b and preserved history | PASS |
| 2. Contract | /mcp, unchanged /api/eval/token and plannedTools | Real token shape, official discovery and empty registry | PASS |
| 3. SDK | DEC-066, server and root manifests, single lock (11 packages added) | npm view (all latest v2), npm ls, TypeScript and builds | PASS |
| 4. Architecture | [app.ts](../apps/server/src/app.ts), [server.ts](../apps/server/src/mcp/server.ts) | Same listener and unchanged commerce packages | PASS |
| 5. HTTP | [http.ts](../apps/server/src/mcp/http.ts), createMcpHandler and toNodeHandler | 2025 handshake and 2026 discovery, notifications, verbs, media and header tests | PASS |
| 6. Authentication | evaluationIdentity and store.evaluation | Missing, invalid, malformed, expired, revoked and cookie rejection tests, live independent revocation | PASS |
| 7. Context | Frozen user, loader, request ID and signal | Two concurrent fixture clients, forged fields rejected and owner reads verified | PASS |
| 8. Registry | SDK tools capability, empty map and typed helpers | Production empty in both modes, typed fixture only in test suite | PASS |
| 9. Security | Exact origins and Host, limits, headersDistinct, inflate:false, auth/cookie stripping | Origin and host checks, 413 and 429, sanitized error/log assertions, secret scan | PASS |
| 10. Errors | HTTP boundary, SDK and toolFailure | Malformed requests, unsupported RPC, method mismatch and safe error tests | PASS |
| 11. Tool mapping | Eight rows above, DEC-053 and proposed DEC-070 | Service signature inspection + P6A-002 readiness review; execution deferred to 6B | DEFERRED BY DESIGN |
| 12. Automation | [MCP tests](../tests/mcp.test.ts) | 20 MCP + 254 prior tests passing (`npm.cmd run verify`) | PASS |
| 13. Live SDK verification | [verify-mcp.mjs](../scripts/verify-mcp.mjs) | Codex (46161 ×2), Owner (46161), Antigravity (46162); all tokens revoked | PASS |
| 14. Inspector CLI / UI | Official Inspector v1.0.9 CLI (`>=22.7.5`) vs v2.20.0 (`^22.23.4`) | v1.0.9 CLI passed (unauth 401 exit 1, auth empty tools exit 0); v2.20.0 UI/CLI blocked on Node 22.23.2 | PARTIAL |
| 15. Performance | Uncached timed calls and controls (`store.evaluation` = 6 sequential DB RTTs) | Owner, Codex & Antigravity samples in [TESTING.md](TESTING.md); no caching added | PASS |
| 16. Documentation | [Execution paths](FLOW.md), decisions, cross-agent handoff | `npm.cmd run docs:check` covers this document | PASS |
| 17. Final checks | Root verify, status, catalogue, restricted runtime and Git checks | [Verification record](TESTING.md) | PASS |
| 18. Boundaries | No tool implementation, schema changes, LLM, deployment or global Node edits | Working tree inspection and read-only catalogue verification | PASS |

## Phase 6B-1 operator contract

Use the official client's tools/list result as the exact JSON Schema for the negotiated connection. [Schemas](../apps/server/src/mcp/schemas.ts) accept native JSON types and reject unknown keys. Of the first four tools only get_menu has a universally required field. Placement always requires confirmationId. Runtime validation additionally enforces action-specific fields and commerce ranges. Text summaries serve text-only hosts. Use structuredContent for complete successful results. Treat all names as untrusted display data.

| Input | Semantics |
| --- | --- |
| search_restaurants | Optional q (restaurant name or ID), restaurantId and dishName (substring). Use diet=veg for vegetarian. Defaults to openOnly=true. One cheapest qualifying example per restaurant, ties by original ID. Restaurant ETA is the fastest match and may differ from the example. |
| get_menu | Required restaurantId. Optional q matches dish name or ID. Default openOnly=false includes informational closed menus, with isOpen and orderable false. With openOnly=true a closed restaurant is inaccessible. |
| Shared filters | restaurantName, cuisine, dishId, city (must match), diet, jainFriendly, excludeAllergens (array), minRestaurantRating, minDishRating, minRating (restaurant in search, dish in menu), minPrice, maxPrice, maxTotal (one serving with fee), minSpice, maxSpice, maxEta (minutes), maxDistance (km), openOnly. Bounds inclusive. Prices in whole INR. |
| Pages | page starts at 1, limit defaults to 20 (1–50), sort defaults to relevance. Also price_asc, price_desc, rating_desc, distance_asc, eta_asc. Stable ID tie-break. Follow hasNextPage. Empty pages succeed without relaxing filters. |
| add_to_cart | Default add. All actions accept optional expectedVersion and idempotencyKey (1–128 characters, initial alphanumeric then letters, digits, period, underscore, colon or hyphen). Only add and replace accept diet, excludeAllergens, maxTotal. No saved profile changes. |
| view_cart | Empty object. Returns the same public shape as an edit. An initial read can create empty storage at version zero. No user-visible edit. checkoutEligible means preview eligibility only (DEC-046). |

### Exact examples

The following argument and structuredContent pairs were generated locally with the supplied catalogue and a synthetic Bengaluru veg profile excluding peanut, budget 300. Delivery uses the standard reference point and zero fee. The edit deliberately tests a soft default. For an explicit order limit, include maxTotal in the edit as well. No listed allergens is not a guarantee against traces.

#### search_restaurants

Call `search_restaurants` with `{"maxTotal":300,"minSpice":4,"maxEta":30,"limit":1}`.

```json
{
  "items": [
    {
      "city": "Bengaluru",
      "cuisine": "North Indian",
      "isOpen": true,
      "id": "R025",
      "name": "Dosa Co 25",
      "rating": 3.6,
      "distanceKm": 3.889123571239139,
      "travelMinutes": 12,
      "etaMinutes": 27,
      "deliveryFee": 0,
      "cheapestPrice": 272,
      "cheapestTotal": 272,
      "matchingDishes": 1,
      "orderable": true,
      "representative": {
        "id": "D0618",
        "name": "Kadai Paneer (Regular)",
        "price": 272,
        "estimatedTotal": 272,
        "etaMinutes": 27,
        "vegType": "veg",
        "jainFriendly": false,
        "allergens": [
          "dairy"
        ],
        "spiceLevel": 4,
        "rating": 3.2
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 1,
    "total": 4,
    "totalPages": 4,
    "hasNextPage": true
  },
  "applied": {
    "categories": [
      "veg"
    ],
    "jain": false,
    "excludeAllergens": [
      "peanut"
    ],
    "maxTotal": 300,
    "openOnly": true
  }
}
```

#### get_menu

Call `get_menu` with `{"restaurantId":"R025","maxTotal":300,"minSpice":4,"maxEta":30}`.

```json
{
  "items": [
    {
      "isOpen": true,
      "distanceKm": 3.889123571239139,
      "travelMinutes": 12,
      "etaMinutes": 27,
      "subtotal": 272,
      "deliveryFee": 0,
      "estimatedTotal": 272,
      "id": "D0618",
      "name": "Kadai Paneer (Regular)",
      "restaurantId": "R025",
      "price": 272,
      "vegType": "veg",
      "jainFriendly": false,
      "allergens": [
        "dairy"
      ],
      "spiceLevel": 4,
      "prepMinutes": 15,
      "rating": 3.2,
      "orderable": true
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false
  },
  "restaurant": {
    "city": "Bengaluru",
    "cuisine": "North Indian",
    "isOpen": true,
    "id": "R025",
    "name": "Dosa Co 25",
    "rating": 3.6
  },
  "applied": {
    "categories": [
      "veg"
    ],
    "jain": false,
    "excludeAllergens": [
      "peanut"
    ],
    "maxTotal": 300,
    "openOnly": false
  }
}
```

#### add_to_cart and view_cart

Call `add_to_cart` with `{"dishId":"D0618","quantity":1}`. Calling `view_cart` with `{}` immediately afterwards returns the same object.

```json
{
  "version": 1,
  "restaurant": {
    "id": "R025",
    "name": "Dosa Co 25",
    "isOpen": true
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
      "allergens": [
        "dairy"
      ],
      "eligible": true,
      "reasons": []
    }
  ],
  "itemCount": 1,
  "distinctItemCount": 1,
  "subtotal": 272,
  "deliveryFee": 0,
  "total": 272,
  "distanceKm": 3.889123571239139,
  "travelMinutes": 12,
  "etaMinutes": 27,
  "defaultBudget": 300,
  "explicitBudget": null,
  "extraAllergens": [],
  "extraDiet": null,
  "effectiveDiet": "veg",
  "excludedAllergens": [
    "peanut"
  ],
  "exceedsDefaultBudget": false,
  "exceedsExplicitBudget": false,
  "requiresHighValueApproval": false,
  "checkoutEligible": true,
  "warnings": []
}
```

### Edits for multi-turn clients

Each example is independent. Send only the fields for that action. Choose a stable key per intended change and keep the original version for retries.

| Intent | Arguments | Service |
| --- | --- | --- |
| Add one, hard budget | `{"dishId":"D0618","maxTotal":300,"expectedVersion":0,"idempotencyKey":"edit-1"}` | addItem |
| Explicit add with exclusions | `{"action":"add","dishId":"D0618","quantity":1,"diet":"veg","excludeAllergens":["peanut"]}` | addItem |
| Make it two | `{"action":"set","dishId":"D0618","quantity":2}` | setItemQuantity |
| Remove that line | `{"action":"remove","dishId":"D0618"}` | removeItem |
| Swap one serving | `{"action":"replace","dishId":"D0618","replacementDishId":"D0602","quantity":1}` | replaceItem. Omit quantity for the entire line |
| Deliberately empty | `{"action":"clear"}` | clearCart |

Quantity is an integer from 1 to 50. A swap cannot exceed the original quantity. The resulting quantity after a merge must also fit. Setting two after the capped add fails with proposedTotal 544. A soft default instead produces a warning. Persisted restrictions only narrow, including across clear. Successful placement resets temporary restrictions. Additional approval is required strictly above INR 2,000. These four tools cannot preview or authorize a purchase.

The SDK reports unknown tools and protocol or argument errors separately from a commerce failure. A business rejection has isError=true, the code as the first text block and JSON in the second block matching `_meta.error`, for example `{"code":"EXPLICIT_BUDGET_EXCEEDED","message":"The proposed total exceeds the hard cart budget.","details":{"explicitBudget":300,"proposedTotal":544}}`. Inspector v1 validates any structuredContent against the success schema, so errors omit that field. Conflict details are limited to currentVersion, currentRestaurantId/requestedRestaurantId or explicitBudget/proposedTotal as appropriate. Use view_cart for names and current state. No driver errors or attacker-supplied explanation strings.

Abort is checked before and after loading the profile. After dispatch the transaction can still commit even if the connection drops. Retry with exactly the same key, operation and parsed payload. Replay is owner and operation scoped, returns the original snapshot before version checks and defaults to 24 hours. Expired or changed payloads conflict. A different action has its own namespace. Without a key, re-read the cart before retrying an uncertain add. An original expectedVersion guards against adding again after a committed change.

### Phase 6B-1 requirement traceability

| Request sections | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| 1–4, 19 | Existing authenticated `/mcp`, SDK `registerTool`, exact 4 strict schemas, no order adapter | [Protocol tests](../tests/mcp.test.ts), both negotiated modes, empty fixture, Inspector v2 `--strict` exit `0` | PASS |
| 5–6 | Discovery & menu in [commerce](../packages/commerce/src/index.ts), `dishName`, bounded examples, closed menu | [SDK commerce tests](../tests/mcp-commerce.test.ts), independent dataset + hostile fields, `0` false label drops | PASS |
| 7–8, 11 | [Cart dispatch](../apps/server/src/mcp/tools.ts), locked restrictions, 5 actions, atomic edits, replay compat | Cart suite, SDK races, keyed rollback, cancellation, `DEC-046`, live `test:mcp:commerce` | PASS |
| 9–10 | [Safe results](../apps/server/src/mcp/results.ts), explicit projections, `_meta.error` + JSON text, no `structuredContent` on errors | 8 source hostile rows + synthetic hostile fields, Inspector v1 & v2 negative checks | PASS |
| 12–14 | [Independent calculation](../tests/expected-dishes.ts), [live script](../scripts/verify-mcp-commerce.mjs) | `293/293` tests, Codex (`46163`/`46164`), owner (`46164`), Antigravity (`46165`), REST parity | PASS |
| 15–16 | Inspector v1.0.9 CLI + owner browser UI; Inspector v2.20.0 CLI (isolated Node `22.24.0`); `K29`/`K30` | Owner browser UI (12 checks) + v2.20.0 CLI (10 checks); v2 browser UI pending | PARTIAL |
| 17–20 | [Flow](FLOW.md), `DEC-072`–`DEC-076`, [handoff](HANDOFF.md) | `docs:check` (`24` docs, `76` decisions), secret scan, checkpoint `P6B1-002` | PASS |
| 6B-2 tools & approval | `preview_order`, `place_order`, `track_order`, `cancel_order`, `DEC-053` / `DEC-070` | Intentionally excluded from Phase 6B-1 | DEFERRED BY DESIGN |

## Checkout over MCP

Use the existing authenticated Streamable HTTP endpoint and the [strict Zod schemas](../apps/server/src/mcp/schemas.ts). Unknown properties fail validation. JSON values must have their native types. Input schemas below omit only descriptive annotations.

### preview_order

```json
{
  "type": "object",
  "properties": {
    "expectedVersion": { "type": "integer", "minimum": 0, "maximum": 2147483647 }
  },
  "additionalProperties": false
}
```

Call with `{}` to review the current cart or `{"expectedVersion":1}` to reject a version mismatch. The adapter maps the latter to expectedCartVersion inside checkout. Preview writes expiring state and replaces older pending previews. It neither changes the cart nor records confirmation. Default lifetime is 300 seconds from issuance. At the exact deadline the ID is invalid. Repeating preview creates a new ID.

Successful structuredContent contains the common fields below plus **cartVersion** (same integer bounds as expectedVersion), **confirmationId** (same opaque string as placement), **expiresAt** (UTC ISO 8601 with Z), **requiresConfirmation** (true), **requiresHighValueApproval** (boolean), **confirmationInstructions** (nonempty string) and **warnings** (array of strict objects with [warning code](../packages/shared/src/cart.ts) and optional dishId). Text presents IDs, quantities, unit and line prices, fee, total, ETA, destination city, deadline, warnings and instructions. Render the structured restaurant and dish names only as untrusted data.

### place_order

```json
{
  "type": "object",
  "properties": {
    "confirmationId": { "type": "string", "pattern": "^[A-Za-z0-9_-]{43}$" },
    "idempotencyKey": { "type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$" }
  },
  "required": ["confirmationId"],
  "additionalProperties": false
}
```

After presenting the exact review and receiving a new affirmative user action, the host submits the ID privately. No extra ordinary tool is required. Recommended host-side pseudocode, where call returns a validated success or throws a sanitized error.

```ts
const preview = await call("preview_order", {})
const { confirmationId, ...review } = preview
if (await presentAndConfirm(review) && !review.requiresHighValueApproval) {
  const request = { confirmationId, idempotencyKey: crypto.randomUUID() }
  await call("place_order", request)
}
```

Keep the exact request in protected host storage for uncertain outcomes. A failed or lost reply cannot establish rollback. Retry only the original keyed payload. A matching stored success within the replay window (default 86,400 s) returns the original receipt, including after expiry of the spent preview. This is a read of an earlier purchase. New placement always needs a valid, current, unspent confirmation. A different key cannot spend that preview again. Reusing an expired key or changing its payload conflicts.

Successful structuredContent contains the common fields plus **orderId** (UUID), **status** (literal PLACED) and **placedAt** (UTC ISO 8601 with Z). The text reports the simulated placement, order ID, total and ETA. No confirmation or approval data is returned.

### Common successful fields

Every field is required. All objects are strict. Money is whole, nonnegative INR. Times are estimates in minutes.

| Field | Shape |
| --- | --- |
| restaurant | Object with original restaurant id and bounded display name |
| delivery | Object with city (one of the six supported cities) and simulated (boolean). No label, address text or coordinates |
| items | Nonempty array of objects with original dishId, bounded name, quantity (integer 1–50), unitPrice and subtotal (line total) |
| subtotal, deliveryFee, total | Nonnegative integers. Fee is applied once |
| currency, etaMinutes | Literal INR and nonnegative integer |

### Trust and error recovery

Only the structured preview carries the ID out of the service. The host returns it as a placement argument. The backend retains a digest. Keep the raw value out of text summaries, model messages, URLs, diagnostics, analytics and browser logs. Third-party hosts may send tool input or structured output to their model. The server cannot guarantee secrecy there. Host submission asserts ordinary consent, which the ID alone cannot prove. Exactly INR 2,000 requires ordinary consent. Above it the existing service demands separate evidence. External approval is incomplete until Phase 6B-2C. The registered REST reauthentication path remains separate.

Missing, empty, malformed or additional arguments (including approved) fail SDK validation before dispatch. REST's CONFIRMATION_REQUIRED is not promised for missing MCP arguments. Handle SDK validation errors separately. On business failure, isError is true, content[0].text is the code, content[1].text is JSON with code, message and any safe details. The same object appears in _meta.error. No structuredContent is sent (DEC-074).

| Codes | Host action |
| --- | --- |
| EMPTY_CART, CART_VERSION_CONFLICT, CART_CHANGED | Recheck view_cart. Ask again on new terms |
| INVALID_CONFIRMATION | Unknown and foreign look identical. Check identity and request a new preview |
| PREVIEW_INVALIDATED, CONFIRMATION_EXPIRED, PROFILE_CHANGED, ADDRESS_CHANGED, PRICE_CHANGED | Review current details and obtain fresh consent. PRICE_CHANGED includes changes to bound items and ETA |
| CONFIRMATION_ALREADY_USED, IDEMPOTENCY_CONFLICT | Check original outcome. Never submit a new purchase as a retry |
| DIET_RESTRICTED, ALLERGEN_CONFLICT, RESTAURANT_CLOSED, EXPLICIT_BUDGET_EXCEEDED, LOCATION_UNAVAILABLE | Resolve the specific conflict. Never silently relax restrictions |
| HIGH_VALUE_APPROVAL_REQUIRED, HIGH_VALUE_APPROVAL_EXPIRED | Stop external checkout. No Boolean, credential argument or repeated call grants approval |
| CANCELLED, INTERNAL_ERROR or connection loss | Resolve uncertain outcome via original key and payload |

### Phase 6B-2A requirement traceability

| Request | Implementation | Evidence and scope | Status |
| --- | --- | --- | --- |
| 1–4, A–C | [Registry](../apps/server/src/mcp/tools.ts), direct checkout, strict schemas | [Both SDK modes](../tests/mcp.test.ts), live `46167`/`46168` discovery, 6 names | PASS |
| 5, D–H | [Preview and projection](../apps/server/src/mcp/checkout.ts), [binding](../packages/commerce/src/checkout/preview.ts) | [SDK tests](../tests/mcp-checkout.test.ts), live `A–I`, owner Inspector v2.20.0 Scenarios A–B/H; no purchase on preview | PASS |
| 6–7, I–V | [Checkout service](../packages/commerce/src/checkout/service.ts), current owner and safety, exact expiry, >2000 guard | Deterministic expiry, changes, 2000/2001 boundary, live stale/foreign/spent/high refusal; external high-value completion deferred to 6B-2C (`K23`), registered positive mocked | PARTIAL |
| 6, 8, W–Z | [Locks and replay](../packages/commerce/src/checkout/transaction.ts), frozen lines, event and reset | Fixture faults, disconnect, edit races, snapshot checks; live different-key SDK race, same-key REST race, rollback, replay | PASS |
| 9–10 | [Failure mapping](../apps/server/src/mcp/results.ts), strict validation, redaction | Negative SDK calls, hostile names, 8 source descriptions, revocation, `cartResult` wording fix (`DEC-081`, `315/315` tests) | PASS |
| 11–13, 15 | Live SDK, REST, database, Inspector v2 and performance | `P6B2A-001` (`46167`), owner (`46167` SDK + **Inspector v2.20.0 browser UI** A–J), `P6B2A-002` (`46168` + CLI `--strict` `0 errors, 8 warnings`); public TLS & other clients (`K29`) and latency (`K30`) remain open | PARTIAL |
| 14, 16–17 | [Recovery](HANDOFF.md), [decisions](DECISION.md), [flow](FLOW.md#checkout-adapter-flow), [inventory](CHANGELOG.md) | `docs:check`, secret scan, checkpoint `P6B2A-002`; zero schema, migration, dependency, dataset or global Node changes | PASS |
| 6B-2B / 6B-2C | `track_order`, `cancel_order`, external passkey/browser approval (`DEC-053`, `DEC-070`) | Intentionally excluded from Phase 6B-2A | DEFERRED BY DESIGN |

> **Inspector v2.20.0 browser setup note (`P6B2A-002`):** Because this server is bearer-only without OAuth dynamic client registration, Inspector v2's initial OAuth DCR probe receives HTTP `404`. Configure `Authorization: Bearer <token>` in the individual server settings to connect cleanly (verified on `http://localhost:46167/mcp`, negotiated `2025-11-25`). The eight `--strict` warnings (`0 errors`) occur strictly on `add_to_cart` and `view_cart` nullable fields `outputSchema.properties.restaurant.anyOf[0].properties.{name,isOpen}` and `outputSchema.properties.items.items.properties.{name,jainFriendly}`; `search_restaurants`, `get_menu`, `preview_order`, `place_order`, `track_order` and `cancel_order` emit `0` warnings. Deferred to Phase 7 Gemini adapter conversion (`DEC-081`, `DEC-083`).

## Order tracking and cancellation over MCP · Phase 6B-2B

### track_order

Annotations: `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`. Never advances, cancels or modifies cart/order state.

Input:

```json
{ "orderId": "00000000-0000-4000-8000-000000000001" }
```

Output (`structuredContent`, example `PLACED` state; `delivery.label`, `nextStatus`, `nextTransitionAt`, and unset timestamp/reason/`previousStatus` keys are intentionally omitted per `DEC-083`):

```json
{
  "orderId": "00000000-0000-4000-8000-000000000001",
  "status": "PLACED",
  "restaurant": { "id": "R025", "name": "Dosa Co 25" },
  "delivery": { "city": "Bengaluru", "simulated": true },
  "items": [{ "dishId": "D0618", "name": "Kadai Paneer (Regular)", "quantity": 1, "unitPrice": 272, "subtotal": 272 }],
  "currency": "INR",
  "subtotal": 272,
  "deliveryFee": 0,
  "total": 272,
  "etaMinutes": 27,
  "simulationAccelerated": true,
  "simulatorScheduled": true,
  "timestamps": {
    "placedAt": "2026-12-25T00:00:00.000Z",
    "updatedAt": "2026-12-25T00:00:00.000Z"
  },
  "timeline": [
    {
      "eventId": "00000000-0000-4000-8000-000000000002",
      "sequence": 1,
      "status": "PLACED",
      "timestamp": "2026-12-25T00:00:00.000Z",
      "source": "checkout"
    }
  ],
  "cancellationEligible": true,
  "warnings": [
    { "code": "SIMULATED_LIFECYCLE" },
    { "code": "ORIGINAL_ESTIMATE_ONLY" }
  ]
}
```

### cancel_order

Annotations: `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`, `openWorldHint: false`. Unkeyed repeats fail with `ORDER_ALREADY_CANCELLED`; clients must supply `idempotencyKey` for safe retries after lost responses (`DEC-084`).

Input:

```json
{
  "orderId": "00000000-0000-4000-8000-000000000001",
  "reason": "Changed my mind",
  "idempotencyKey": "manual-cancel-001"
}
```

Output (`structuredContent`):

```json
{
  "orderId": "00000000-0000-4000-8000-000000000001",
  "previousStatus": "PLACED",
  "status": "CANCELLED",
  "cancelledAt": "2026-12-25T00:00:05.000Z",
  "cancellationReason": "Changed my mind",
  "simulated": true,
  "message": "Your simulated order has been cancelled. No real payment or refund was processed."
}
```

### Multi-turn order resolution guidance (Phase 7 Genie)

- **"Can I cancel my order?"** → Call `track_order` to inspect `cancellationEligible`; never call `cancel_order` on an eligibility question.
- **"Where is my order?" / "Has my food arrived?"** → Use the public `orderId` from the authenticated conversation state (or owner-scoped `GET /api/orders` history in trusted host code); never fabricate rider locations or remaining delivery minutes.
- **"Cancel my order."** → Resolve the exact target `orderId`; if multiple orders could match, ask one clarifying question before calling `cancel_order`.
- None of the 40 original v1 `data/intents.json` entries test tracking or cancellation directly; keep synthetic lifecycle checks separate from M6 intent scores.

### Phase 6B-2B requirement traceability

| Request | Implementation | Evidence and scope | Status |
| --- | --- | --- | --- |
| Exact 8 production tools & names | [tools.ts](../apps/server/src/mcp/tools.ts), [lifecycle.ts](../apps/server/src/mcp/lifecycle.ts), [app.ts](../apps/server/src/app.ts) | [mcp.test.ts](../tests/mcp.test.ts) (`auto` & `legacy`), live `46169`/`46170` discovery, Inspector v2.20.0 CLI (`8` tools) | PASS |
| `track_order` (all 6 stages, immutable snapshots, UTC `Z`, warnings, read-only) | `lifecycleTools` → `createOrderLifecycleService().trackOrder` (`RepeatableRead`), `trackOutput` | [mcp-lifecycle.test.ts](../tests/mcp-lifecycle.test.ts) (all 6 stages + mutated catalogue + `K25` unscheduled), live `46170` `DELIVERED` & `CANCELLED` | PASS |
| `cancel_order` (`PLACED`/`ACCEPTED` only, reason validation, `simulated: true`, `idempotentHint: false`) | `lifecycleTools` → `createOrderLifecycleService().cancelOrder`, `cancelInput`, `cancelOutput` | `mcp-lifecycle.test.ts` (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, repeat, reason bounds), live `46170` & Inspector CLI | PASS |
| Concurrency, simulator races, rollback & idempotent replay | Shared conditional `UPDATE` + single retry, `order_events`, `replay("cancel")` | `mcp-lifecycle.test.ts` (concurrent cancel, `PLACED→ACCEPTED` & `ACCEPTED→PREPARING` races, event rollback), live `46170` race + replay + conflict + post-deadline check; hosted `duplicateEvents: 0` | PASS |
| Security, privacy, cross-user isolation & error translation | Strict Zod, omitted `delivery.label`/`nextTransitionAt`, `catalogueLabel`, `toolFailure` (8 lifecycle codes) | Identical foreign/unknown `ORDER_NOT_FOUND`, 401 missing/revoked, hostile reason kept out of prose, `0` leaks | PASS |
| Live 8-tool SDK & Inspector v2 CLI verification | [verify-mcp-lifecycle.mjs](../scripts/verify-mcp-lifecycle.mjs), `npm.cmd run test:mcp:lifecycle` | `46169` (`sim off`), `46170` (`sim on` + owner completed run, `0` leftovers), Inspector v2.20.0 CLI (`0 errors, 8 warnings across 2 tools`, `0` new warnings), `12/12` tokens revoked | PASS |
| Owner Inspector v2.20.0 browser UI (`track_order`/`cancel_order`), HTTPS & latency | Manual steps in [TESTING.md](TESTING.md#manual-powershell-and-inspector-v2-steps-p6b2b-001) | Owner verified 6 tools in `P6B2A-002` and `test:mcp:lifecycle` in `P6B2B-002`; 8-tool browser UI, HTTPS (`K29`), external clients and latency (`K30`) remain open | PARTIAL |
| Phase 6B-2C (external high-value approval), Gemini, SSE | Intentionally excluded (`DEC-053`, `DEC-070`, `K23`) | Fail-closed above INR 2,000 | DEFERRED BY DESIGN |

### High-value approval boundary · P6B2C-001

All **8** MCP tool names and schemas are unchanged. `preview_order` and `HIGH_VALUE_APPROVAL_REQUIRED` now point registered users to the trusted Twiggy `/approve` browser page while explicitly stating that evaluation bearer-only connections cannot self-approve above INR `2,000` (`DEC-086`, `DEC-087`). Forged flags (`approved`, `highValueApproved`, `confirmedTwice`, `skipApproval`, `requiresHighValueApproval`) are rejected before dispatch. No 9th mandatory MCP tool was added. `P6B2C-002` adds `DELIVERY_LOCATION_UNSERVICEABLE` message translation (`DEC-089`) and documents Phase 7A short-lived server-side registered-user MCP delegation (`DEC-090`).

### Phase 7A MCP client & delegation update · `P7A-001`

- Exact **8** production MCP tools, schemas, and guardrails remain completely unchanged (zero duplicate tools registered).
- Added reusable server-side client [`apps/server/src/agent/mcp-client.ts`](../apps/server/src/agent/mcp-client.ts) using `@modelcontextprotocol/client@2.6.0` (moved into `@twiggy/server` runtime dependencies) to connect strictly over Streamable HTTP `/mcp`, validate all 8 required tools, enforce timeouts/abort propagation, sanitize errors, measure call latency, and close cleanly.
- Updated [`apps/server/src/mcp/http.ts`](../apps/server/src/mcp/http.ts) to call `mcpPrincipal()`, accepting either existing `tg_eval_` bearers or short-lived, SHA-256-hashed, audience-scoped (`mcp:twiggy`), revocable `tg_del_` registered-user delegation bearers (`DEC-090`–`DEC-092`). Raw Supabase JWTs, cookies, and query parameters remain rejected (`401`). Additive migration `20261225000100_mcp_delegations` is **deployed and checksum-verified** (`8/8` matching LF checksums), and live registered-user delegation is **owner-verified (`P7A-003`, `2/2` revoked, `0` active)**. See [AI_AGENT.md](AI_AGENT.md).
- Phases 7B/7C (`P7B-003`, `P7C-003`) preserve all **8** MCP tools unchanged; `place_order` and `cancel_order` are invoked over MCP **exclusively** by the deterministic server-side confirmation state machine after explicit user confirmation (`DEC-095`–`DEC-104`). Reusable immutable 8-tool schema metadata skips redundant `tools/list` on subsequent turns while `client.connect` authentication and revocation still run live on every request (`DEC-102`). See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md).
