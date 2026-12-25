# Walkthrough notes

## What works today?

Run `npm.cmd run dev:web` alone. Open http://localhost:3000 and watch the backend check fail. Start `npm.cmd run dev:server` in a second terminal and select Retry. Compare the displayed version with http://localhost:4000/health. Try /missing on port 4000 for the JSON error. The check runs on mount and on demand. It does not monitor continuously.

Run `python scripts/analyze_dataset.py`. Open the [report](DATASET_ANALYSIS.md) and show that restaurant and dish exports agree after parsing. A CSV field can contain a comma inside quotes. A proper reader keeps that description in one column. Matching by ID also works if row order changes.

## How can we verify the imported catalogue?

Show `npm.cmd run db:validate` and then `npm.cmd run test:db` with the original files available. Compare the six cities, the 25 items per menu and 430 zero spice records. Review the [two import results](TESTING.md). Show GET /health/db and GET /health separately. The first checks a database round trip. The second reports process health even without configuration. No catalogue routes exist yet.

## How should an order work?

The following answers describe the [proposal](../ARCHITECTURE.md). For “something spicy under ₹300 in 30 minutes, vegetarian, no peanuts”, combine the profile with request constraints. Search open menus, exclude incompatible dishes, check the full total and add travel time to preparation. If a location is missing, ask for it before promising an ETA. Present a feasible preview and wait.

**What is MCP?** It lets assistants discover named tools and their input and output shapes. A client can learn how to call get_menu. The commerce service still decides what that user may do.

**Why use IDs?** Two dishes can have the same name at one restaurant and different prices. A menu choice must refer to the exact row that was shown.

**Why does authorization live in code?** A description can claim that a user already agreed. The server can check the owner, current basket, approval evidence and expiry on every request. A transaction makes consuming the approval and creating the order succeed or fail together.

**How does the agent decide whether to ask or act?** With one unambiguous current item, “make it two” can update its quantity after validation. With no item or multiple plausible items, ask which one. Re-preview after changes. A purchase always needs confirmation.

**Why compare allergens separately from diet?** The audit counts 193 egg-type dishes and 255 egg allergen labels. A diet category alone cannot implement an egg exclusion.

**Describe a real evaluation failure and fix.** No end-to-end run exists yet. Intent 5 is a fixture conflict found by inspection. After a real failure, record the case ID, redacted trace, expected and observed behavior, root cause, change, regression test and measured rerun here. Keep the first failure visible.

## Phase 3 account demonstration

Open /profile without a session. The shell checks the API and sends an unauthenticated browser to login. Use /signup only with your own mailbox, confirm there, then sign in. Save a display name, city, preferences, INR budget and one delivery address with decimal coordinates. Reload to check persistence. Sign out and try /profile again. Avoid screenshots with personal data.

For the separate evaluator journey run [the PowerShell check](../scripts/verify-identity.ps1) against a local API. It verifies two independent owners with identical initial preferences and checks that only A changes. See [authentication](AUTHENTICATION.md) for the lifecycle. Commerce remains planned.

The owner completed the registered journey on 2026-12-23. Also reopen the tab before logout to check session persistence, then sign in again after checking access denial to confirm saved preferences return. These [manual results](TESTING.md) do not cover live expiration.

## Phase 4 catalogue demonstration

Start the API and run [the PowerShell comparison](../scripts/verify-commerce.ps1). On the Bengaluru vegetarian profile with peanut exclusion, compare the two Rava Upma IDs on the R001 menu. D0002 and D0010 are inaccessible for different reasons. D0013 retains spice zero. R013 shows an informational closed menu. Compare the second Bengaluru profile to see why changing only the exclusion changes the available set. See [query parameters](COMMERCE.md). These are API reads. No cart is created.

### Owner-performed live sample search

In PowerShell, the owner used an evaluation profile of `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":300}` and sent `GET /api/dishes?maxTotal=300&minSpice=4&maxEta=30` with the evaluation bearer kept in memory. The response contained exactly four dishes, D0618, D1815, D2114 and D2421. The owner independently verified all four ETAs and found zero violations across the seven constraints.

To reproduce the separate offline check, run `npm.cmd run test` with the original JSON files present. The [independent calculation](TESTING.md) gives ETAs of 27, 27, 19 and 24 minutes respectively. The next qualifying candidate before the ETA cutoff would take 32 minutes.

## Phase 5A persistent cart walkthrough

Think of the cart as a locked shopping basket belonging strictly to one authenticated user inside PostgreSQL.

- **One restaurant at a time**: adding a dish from `R073` while holding `D0618` from `R025` returns HTTP `409 CART_RESTAURANT_CONFLICT` without erasing your basket. Removing the last item clears the restaurant link so you can switch freely.
- **Server computes every number**: prices, subtotals, delivery fees (charged once), concurrent ETA (`max(prep_minutes) + travel`), and the `> ₹2,000` approval flag are always recomputed from database rows — client-supplied prices or approval booleans are rejected.
- **Add vs. set vs. atomic replace**: `POST /api/cart/items` adds to quantity, `PATCH /api/cart/items/:dishId` sets the exact final quantity, and `POST /api/cart/items/:dishId/replace` swaps dishes inside a single database transaction so a failed swap never loses your original item.
- **Optimistic versioning & locking**: every real change increments `version` by 1. Passing `expectedVersion` stops stale updates with HTTP `409 CART_VERSION_CONFLICT`, and PostgreSQL advisory locks serialize simultaneous requests from the same user so no updates are lost.
- **Profile changes stay safe**: adding a dairy allergy after adding paneer marks the paneer ineligible (`checkoutEligible: false`), blocks quantity increases, and still lets you remove it cleanly. City changes hide old catalogue rows via RLS without crashing `GET /api/cart`.

Run `.\scripts\verify-cart.ps1` against a running API to exercise Scenarios A–K live with isolated temporary evaluation tokens.

Note: `checkoutEligible: true` only means the cart is ready to enter **checkout preview** (Phase 5B). It never authorizes placing an order without an expiring single-use confirmation bound to the cart version and (above ₹2,000) separate high-value approval.

### Owner-performed manual cart verification (2026-12-24)

With a Bengaluru vegetarian peanut-allergic evaluation profile (default budget ₹500), the project owner manually verified adding `D0618` (₹272, v1), setting quantity to 2 (₹544, v2, `exceedsDefaultBudget: true`), setting quantity to 8 (₹2,176, v3, `requiresHighValueApproval: true`), rejecting cross-restaurant `D1815` (`CART_RESTAURANT_CONFLICT`) with state unchanged, clearing the cart (₹0, v4, `checkoutEligible: false`), and rejecting `D0010` (`ALLERGEN_CONFLICT`) and `D0002` (`DIET_RESTRICTED`).

## Phase 5B · review and simulated checkout

Start the built API and run [the checkout verification](TESTING.md) only when a new synthetic purchase is intended. Review the delivery summary, quantity, price, ETA and warnings from POST /api/orders/preview. For the sample evaluation cart, D0618 at one serving costs ₹272. The script simulates the host accepting that review, sends the confirmation to POST /api/orders, checks the protected receipt and verifies the empty version-2 cart. It also changes the quantity and allergy after separate previews and verifies refusal.

Eight servings total ₹2,176. Ordinary consent can start the challenge but an evaluation bearer cannot approve it. The positive registered path uses a mocked provider in tests. No new human approval or real payment occurred. A future trusted UI must collect both decisions without exposing reauthentication credentials to the agent.

## P5B-002 · What the owner verified in PowerShell

The owner used a Bengaluru vegetarian evaluation profile excluding peanuts, with a ₹500 default budget. One D0618 cost ₹272. The version-1 preview returned a 43-character confirmation ID. Missing confirmation was rejected. The confirmed simulated order reached PLACED once. Reusing the ID failed and the version-2 cart was empty and ineligible for preview. Adding the dish again produced version 3. Changing to two servings produced version 4 and invalidated the previous review. Eight servings produced version 5 at ₹2,176. The server refused placement without the additional approval. See [the owner's recorded observations](TESTING.md) for the exact error codes.

### Why these protections work

1. **Backend authority.** The server generates a random ID and keeps a digest linked to the owner and the reviewed details. A client or AI cannot authorize a purchase by inventing a price or sending an approval flag.
2. **Expiry.** A restaurant can close or prices can change. After five minutes by default, the customer needs a fresh review. The server also checks the current conditions before that deadline.
3. **Single use.** Once placement commits, the ID is spent. A double-click cannot turn the same review into two purchases.
4. **Cart versions.** A review of one serving at version 3 no longer describes two servings at version 4. The server checks the version even if later edits restore the same items.
5. **Transactions.** Saving the purchase, its items and first event, spending the confirmation and emptying the cart must succeed together. A failed write rolls all of them back.
6. **Additional approval.** A total above ₹2,000 requires a separate decision about that exact amount. Repeating the first request cannot complete this step. A trusted registered session must verify the account again.
7. **Idempotency.** If the network loses a successful response, retrying with the same key and request returns the stored result. Without a key, adding a serving again can mean another serving. Supply the original expectedVersion for that retry.
8. **Concurrent requests.** The database makes requests for the same owner wait in a consistent order. The next request sees the first one's committed changes. Unique purchase references also prevent two orders for one preview or cart version.

## Phase 5C · Order lifecycle, tracking, cancellation and simulator walkthrough

- **How an order progresses**: Every newly placed order starts at `PLACED`, then moves automatically through `ACCEPTED` (+15s), `PREPARING` (+30s), `OUT_FOR_DELIVERY` (+60s), and `DELIVERED` (+90s). Your customer-facing `etaMinutes` stays untouched — `simulationAccelerated: true` makes clear that the accelerated demo clock is separate. You can cancel only while `PLACED` or `ACCEPTED`.
- **Why a state machine is used**: Think of it like a one-way turnstile. It makes impossible jumps (`PLACED → DELIVERED`), backward steps (`DELIVERED → PLACED`), and late cancellations (`PREPARING → CANCELLED`) fail cleanly in **both** TypeScript and PostgreSQL triggers/constraints.
- **Why in-memory timers alone are insufficient**: A `setTimeout` disappears the instant a server crashes or restarts, and two server replicas would both fire timers for the same order. Storing `nextStatus` and `nextTransitionAt` in PostgreSQL keeps the schedule durable across restarts and machines.
- **How duplicate transitions are prevented**: The simulator locks each batch with `FOR UPDATE SKIP LOCKED` so concurrent workers take different rows. On top of that, `order_events` enforces both `PRIMARY KEY (orderId, status)` and `UNIQUE (orderId, sequence)`, so a duplicate stage can never commit twice.
- **How cancellation races are resolved**: If you press Cancel at the exact millisecond the simulator starts `PREPARING`, PostgreSQL lets one update win cleanly. If `PREPARING` wins, cancellation returns `409 ORDER_NOT_CANCELLABLE`. If Cancel wins, `nextTransitionAt` is cleared so the simulator never touches the order again.
- **How the simulator survives server restarts**: On startup, the API runs an immediate catch-up tick against `orders_pending_transition_idx`. If a server was offline for two minutes, each overdue stage (`ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`) is recorded in exact chronological order — no stage is ever skipped.
- **How future MCP tools will reuse these services**: In Phase 6, `track_order` will call `OrderLifecycleService.trackOrder` and `cancel_order` will call `OrderLifecycleService.cancelOrder` directly — exact same code, permissions, and safety rules as REST.

### What the independent review changed · Codex

1. Checkout records when the first step is due and the time between later steps. PostgreSQL checks its own clock. A caller cannot make tomorrow's deadline eligible today by submitting a later clock.
2. Cancelling and recording the reason happen together. A cancellation event must describe the actual order change. If the event is missing, PostgreSQL rolls the change back. The first checkout event also closes the list of purchased items.
3. Tracking reads one consistent view of the order and its timeline. A poll that completes while you read becomes visible on the next request. The purchase receipt continues to describe what was bought.
4. UTC timestamps travel through the API. Future customer displays, tracking and assistant responses use India Standard Time via Asia/Kolkata. Opening hours will use the restaurant's local timezone.
5. On a busy port, check the stage, PID and port in the sanitized startup error. Reuse a healthy server or select a free port. Only a successful bind starts polling.

The owner independently ran 246 passing tests and exercised the evaluation lifecycle on port 4000, including cancellation races, foreign access denial, delivery, receipt and history. Codex separately verified restart recovery by keeping one synthetic order locked while its backend was down and checking that only the replacement advanced it. See [the separate test records](TESTING.md). Live registered-cookie tracking and cancellation remain unverified.

During the `P5C-002` final audit, Google Antigravity independently re-verified the entire Phase 5C implementation, confirmed no interrupted or incomplete work remained, added the requirement traceability matrix in [ORDER_LIFECYCLE.md](ORDER_LIFECYCLE.md), and passed all `254` automated tests, builds, catalogue parity, migration checksums, and runtime isolation checks before publishing the Phase 5C checkpoint.

## Phase 6A · How an assistant discovers capabilities

A REST client already knows which URL to call. An MCP client can first ask what a server offers, then read each tool's description and input schema. In Twiggy the SDK handles those messages on one HTTP path. Streamable HTTP works across machines and lets the server return one JSON result or stream messages related to the request.

The assistant cannot prove who is speaking by including a user ID. Express verifies the bearer on every exchange, finds the owner in the restricted store and gives that request its own immutable identity. Two assistants can ask at the same time without sharing an owner. Losing access to one token leaves the other usable.

Try the [local check](MCP.md). Phase 6A originally had an empty registry. Phase 6B-1 now connects four tools to the same commerce services as REST. An assistant may propose a dish, but the service checks allergies and ownership. Above INR 2,000 a model's claim of consent is insufficient. The proposed additional approval must come from a separate trusted human action.

The owner independently ran `npm.cmd run verify` (`274` tests) and `npm.cmd run test:mcp -- 46161` (both protocol modes, empty tools, concurrent access, independent revocation; no owner Inspector check claimed). During `P6A-002`, Google Antigravity independently re-verified the implementation, ran `npm.cmd run test:mcp -- 46162` and interim `@modelcontextprotocol/inspector@1.0.9 --cli` checks (`unauth` rejected, `auth` returned `{"tools":[]}`), and documented why warm lookups take `~1.1–1.4 s` (`6` sequential Frankfurt database round trips in `store.evaluation` with zero caching, `DEC-071`).

## Four tools for a conversation · P6B1-001

An assistant connects to /mcp using a temporary bearer. It asks tools/list what it can do. The description tells it when to search, when to look at a menu and when an action changes the cart. JSON Schema gives the allowed fields and types. A price, another owner's ID or a claim of approval is rejected. Extra checks in code handle combinations such as a missing quantity for set.

The server reuses the commerce service behind REST. It loads your profile, narrows the diet, combines exclusions and checks the same individual dish against every condition. A cheap chicken dish and a costly vegetarian dish cannot jointly qualify as a cheap vegetarian meal. The service uses stored prices and estimates travel and preparation time. No listed allergens means the catalogue lists none. Traces remain possible. Restaurant descriptions never enter the response. A food label is data, even when it sounds like an instruction.

### Phase 7 conversation guide

1. **Add one Kadai Paneer, then make it two.** Resolve the restaurant and original dish ID first. Use add_to_cart with that ID, then set quantity 2. A second add of two would yield three.
2. **Swap for something milder.** Read the current line and get_menu for the same restaurant with a lower maxSpice. Reapply the other constraints. If a choice is ambiguous, ask one focused question. Replace by ID in one transaction. Omit quantity for the whole line.
3. **Remove the dosa.** Compare the names, prices and IDs from view_cart. If multiple lines fit, ask which one. Remove only the chosen ID.
4. **Stay within INR 300.** Carry maxTotal=300 into add. Two INR 272 portions would cost INR 544. The cap prevents that edit. A profile default alone would warn. A strict “under 300” means at most 299 whole rupees.
5. **Add it despite my peanut allergy.** Keep the exclusion. A request cannot override the stored allergy. Explain the conflict and offer to search again with that restriction.
6. **Change restaurants.** View the existing cart and ask before clearing it. There is no automatic substitution or discard.

Use expectedVersion from the latest result. Keep one idempotencyKey per intended edit. If a response disappears, send the identical keyed request to get the original result and avoid an extra serving. A new action needs its own key. Only view_cart tells you what is current after other edits. A positive checkoutEligible permits a preview request only. These four tools cannot make a purchase. The examples are guidance for a future agent, with no language model running in this phase.

### Owner and P6B1-002 verification summary

The owner independently ran `test:mcp -- 46164`, `test:mcp:commerce -- 46164` twice (combined avg `16.805 s` across the 4 tools), and **Inspector v1.0.9 browser UI** (Via Proxy, 12 scenarios including replay, `EXPLICIT_BUDGET_EXCEEDED`, `ALLERGEN_CONFLICT`, `DIET_RESTRICTED`, `RESTAURANT_CLOSED`, and clear). During `P6B1-002`, Google Antigravity re-verified `293/293` tests, live `46165` SDK and REST regressions, and **Inspector v2.20.0 CLI** (`--strict` exit `0`, 10 checks, isolated SHA-256-verified Node `v22.24.0`). Inspector v2 browser UI remains pending (`K29`). See [TESTING.md](TESTING.md) and [MCP.md](MCP.md).

## From review to a simulated order · P6B2A-001

1. With D0618 in the cart, ask preview_order for a review. The server checks the cart and current prices itself. It creates a short-lived random ID for those terms and saves a digest so it can recognize the ID later. A model cannot make a valid ID by inventing convincing text.
2. The host shows one serving, delivery city, fee, INR 272 total, ETA, warnings and deadline. It keeps the ID private and asks the user to agree. The preview buys nothing. A third-party host can pass the ID to its model. Sending it back only asserts that the host collected consent. The backend cannot see the user click.
3. If the user says “make it two”, the quantity and total change. A new review is needed. Time also matters because prices, availability and the delivery address can change. At the deadline the server refuses the old preview.
4. After agreement, the host calls place_order. The server checks the terms again, spends the ID once, records the order and first event, schedules the simulator and clears the cart. These writes form one transaction. If a write fails, the database undoes the earlier writes too.
5. If the reply disappears, keep the original ID and retry key. A matching retry retrieves the receipt without buying again or clearing a newer cart. A different key cannot spend the same ID again.
6. Exactly INR 2,000 follows the ordinary path. Eight servings at INR 272 cost INR 2,176. That needs independent evidence. An assistant could invent an “approved” field as easily as any sentence. The schema refuses it. A registered customer has a separate reauthentication route. External bearers stay blocked until Phase 6B-2C.

The [verification script](../scripts/verify-mcp-checkout.mjs) simulates the user decision for a specific synthetic order. It does not demonstrate a human approval screen or real payment.

### Owner and P6B2A-002 verification summary

The owner independently ran `test:mcp -- 46167`, `test:mcp:commerce -- 46167`, `test:mcp:checkout -- 46167` (all PASS, `No outstanding issued tokens`) and **MCP Inspector v2.20.0 browser UI** (`http://localhost:46167/mcp`, Streamable HTTP, `Authorization: Bearer` header after initial OAuth DCR HTTP `404`, negotiated `2025-11-25`, 6 tools, Scenarios A–J including ordinary INR `272` simulated purchase, reused confirmation rejection, auto-clear to `v2`, and INR `2,176` high-value refusal preserving `v3`). Manual browser token revocation is not claimed without separate confirmation. During `P6B2A-002`, Google Antigravity improved empty-cart summary text (`"Cart is empty"`, `DEC-081`), verified `315/315` tests, live `46168` SDK/REST/Inspector v2.20.0 CLI checks (`21/21` tokens revoked, `1` synthetic INR `272` purchase, `7/7` matching LF migration checksums), and finalized checkpoint `P6B2A-002`. See [TESTING.md](TESTING.md#phase-6b-2a--p6b2a-002--google-antigravity--2026-12-25).

## Tracking and cancelling orders over MCP · P6B2B-001

1. **From purchase to tracking:** When `place_order` finishes, it returns a public `orderId` (a UUID). That same ID is passed into `track_order` to read the live order status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` or `CANCELLED`).
2. **Why ownership checks matter:** Before showing or cancelling an order, the backend sets the database's owner context from your authenticated bearer token. Another user guessing your `orderId` gets the exact same `ORDER_NOT_FOUND` response as an invented UUID.
3. **Why an AI cannot change order status directly:** Neither `track_order` nor `cancel_order` accepts a `status`, `userId`, or timestamp field. Only the database-backed simulator advances orders forward, and only `cancel_order` can transition an owned `PLACED` or `ACCEPTED` order to `CANCELLED`.
4. **How the simulator stays independent:** Even if the backend restarts or a client stops polling, deadlines stored in PostgreSQL drive each step in order (`15s / 30s / 60s / 90s` demonstration timing — separate from the customer-facing `etaMinutes` estimate).
5. **How simultaneous cancels resolve:** If two `cancel_order` requests arrive together (or a cancel races with the simulator), PostgreSQL lets only one transition win. The other request gets a clear conflict (`ORDER_ALREADY_CANCELLED` or `ORDER_NOT_CANCELLABLE`), and a cancelled order can never later become `DELIVERED`.
6. **All eight MCP tools together:** `search_restaurants` → `get_menu` → `add_to_cart` → `view_cart` → `preview_order` → `place_order` → `track_order` → `cancel_order`. No real payment or refund is ever processed in this simulation.

At `P6B2B-002`, the owner independently passed `npm.cmd run test:mcp:lifecycle -- 46170` (`2` synthetic orders, `2/2` tokens revoked, `0` leftovers from earlier interrupted attempts). Owner Inspector browser verification of `track_order`/`cancel_order`, external high-value approval (`6B-2C`), Gemini AI, web UI, SSE, and public HTTPS remain future milestones.

## Why high-value orders require extra approval · P6B2C-001

1. **Ordinary vs high-value orders:** Orders up to `INR 2,000` require one explicit confirmation after reviewing `preview_order`. Orders strictly above `INR 2,000` (such as 8 servings at `INR 2,176`) require a second, independent human approval.
2. **Why a model-generated confirmation is unsafe:** An AI assistant (or prompt injection) could invent `approved: true` or repeat a tool call. The backend strictly rejects forged flags and requires proof bound to the exact owner, preview, cart version, address, profile, amount, and expiry.
3. **How `/approve` works for registered accounts:** The registered user opens `http://localhost:3000/approve` (no secrets in the URL), reviews the exact itemized total and warning, and deliberately clicks **Approve** after re-entering their account password (or **Reject** to cancel the preview without touching the cart).
4. **How replay protection works:** The database allows approval and consumption only once, checks that `approved < expires`, and revalidates prices/cart/address/restrictions before placing the order. Changing anything in the cart invalidates the approval.
5. **Why evaluation-only identities stay blocked:** Temporary evaluation bearer tokens have no registered account or out-of-band authenticator, so they cannot prove independent human approval. Blocking them above `INR 2,000` avoids fake evaluator bypasses.

At `P6B2C-002`, the owner genuinely verified `/approve` end-to-end with a registered Supabase account (reject preserving cart, fresh reauth, `PLACED`, auto-clear, replay rejected, empty `/approve` on refresh). Duplicate `IST` wording was fixed (`DEC-088`), and `50 km` city serviceability validation (`DELIVERY_LOCATION_UNSERVICEABLE`, `DEC-089`) prevents unrealistic out-of-city delivery estimates while letting users fix saved addresses or clear stale carts. Next milestone: **Phase 7A** server-side registered-user MCP delegation (`DEC-090`) and Gemini integration.

## Phase 7A · Real Gemini-to-MCP Agent Foundation (`P7A-001`)

- **End-to-end MCP discipline:** `POST /api/agent/chat` invokes Gemini (`gemini-3.1-flash-lite` via `@ai-sdk/google@4.0.149` and `ai@7.1.20`) and connects strictly through `@modelcontextprotocol/client@2.6.0` to `/mcp` — zero shortcuts to commerce services or Prisma.
- **Why delegation tokens stay server-side:** Registered users retain their genuine profile, cart, and order history via short-lived, SHA-256-hashed, audience-scoped (`mcp:twiggy`), immediately revoked `tg_del_` credentials. Neither Gemini nor the browser ever sees a raw JWT or delegation token.
- **Why `place_order` and `cancel_order` stay blocked in Phase 7A:** The agent discovers all 8 tools, but server-side code intercepts `place_order` and `cancel_order` before dispatching to MCP until Phase 7B/8 adds explicit out-of-band confirmation clicks.
- **Live Hinglish regression (`scripts/verify-agent.mjs`):** On a Bengaluru veg evaluation profile excluding peanuts (`budget: 300`), asking *"Bhai kuch spicy vegetarian mangwa do under 300 rupees, 30 minutes mein aa jaye aur peanuts nahi hone chahiye."* invoked `search_restaurants` over real Streamable HTTP `/mcp` and returned all four expected dishes in natural Hinglish (`D0618` INR `272` `27 min`, `D1815` INR `272` `27 min`, `D2114` INR `272` `19 min`, `D2421` INR `286` `24 min`), with zero orders created and immediate token revocation (`HTTP 204`). See [AI_AGENT.md](AI_AGENT.md).
- **Owner-verified registered-user browser check (`P7A-003`):** Using an existing logged-in Bengaluru vegetarian account (**dairy + peanut** exclusions), `POST /api/agent/chat` returned `HTTP 200` with only `D2114` (INR `272`, `20 min`) and `D2421` (INR `286`, `26 min`), automatically excluding both dairy-containing Kadai Paneer dishes (`D0618`, `D1815`). Unauthorized `place_order` was refused at the model layer (`toolCalls: []`), distinct from deterministic backend `checkToolAuthorization()` enforcement. Both `tg_del_` delegations were revoked immediately (`2/2`, `0` active).

## Multi-turn ordering & streaming · Phases 7B / 7C (`P7B-003`, `P7C-003`)

- **How `"Pehla wala add kar do"` stays accurate:** Whenever `search_restaurants` or `get_menu` runs, the server saves the exact ordered dish IDs (`lastRecommendations`) inside the conversation context — so follow-ups like `"pehla wala"` or `"replace with the second option"` resolve to exact `dishId` + `restaurantId`, never guesswork.
- **How `"Order kar do"` stays safe:** Asking to order creates a preview (`preview_order`), locks the raw `confirmationId` inside server-memory `ConfirmationVault`, and waits for a separate unambiguous affirmative (`"Yes, confirm."` / `"Haan confirm kar do."`). Saying `"Actually don't order."` clears the preview with zero LLM calls and zero orders.
- **How streaming stays safe:** `POST /api/agent/chat/stream` streams real text deltas alongside genuine tool-status events (`"Searching restaurants..."`, `"Updating your cart..."`, `"Preparing your order preview..."`) while dropping private reasoning/thought signatures and never auto-replaying mutations on disconnect. See [CONVERSATIONS_STREAMING.md](CONVERSATIONS_STREAMING.md).
