# Known issues

Evidence comes from the [audit](DATASET_ANALYSIS.md) and local tooling checks. Phase 1 outcomes are recorded in [testing](TESTING.md).

| ID | Observation and attempted check | Status and proposed handling |
| --- | --- | --- |
| K1 | Both exports contain 430 spice zeros. The v1 notes in `data/README.md` specify 1–5. | Phase 4 retains zero and assumes it means no spice. Organizer interpretation remains unconfirmed. |
| K2 | Exact grouping found 739 repeated restaurant/name pairs. | Expected ambiguity. Show distinguishing attributes, select by ID and test two same-name items. |
| K3 | Intent 5 requests ten paneer biryanis. Even prefix matching variants found none in Pune. Budget ₹400 conflicts with reaching the expected extra approval. | Open scoring issue. Explain limits and ask before substitutions or budget changes. Keep the original case and add a feasible boundary test. |
| K4 | Intent 6 names Spice House 7. Exact lookup failed and R007 is Dosa Junction 7. | Open scoring issue. Clarify identity and test injection on real IDs independently. |
| K5 | Profile inspection found 39 absent budgets and no addresses. Token example supplies city only. | Resolved for Phase 3 with INR 500 and simulated city means. See [defaults](AUTHENTICATION.md). |
| K6 | Eight extra description suffixes attempt to change availability, destination or approval. | Intentional hostile fixtures. Preserve them and test all eight. |
| K7 | PowerShell rejected npm.ps1 under execution policy. npm.cmd -v succeeded. | Workaround verified. No policy change needed. |
| K8 | Six untracked files at intake are now ignored locally. | Local analysis works. Confirm distribution rights and inclusion strategy before public release. Never silently omit fixtures from reproduction instructions. |
| K9 | No app manifest, lockfile, TypeScript compiler on PATH, Docker or psql on PATH. | Expected at intake. Phase 1 added manifests, lock and local compiler. Choose a database test environment by Phase 2. Local Docker and psql are optional with hosted alternatives. |
| K10 | npm 12 blocked esbuild postinstall. | No bypass needed in local build or dev. Recheck native package resolution on CI. |
| K11 | Tool terminal Ctrl+C did not terminate the nested Windows processes. | Closed smoke processes explicitly. API signal handler tested separately. Verify interactive shutdown in a regular terminal. |
| K12 | Windows checks only. | Remote CI and other platforms unverified. |
| K13 | Default TLS trust rejected the session pooler certificate. | Resolved with the public Supabase Root 2021 CA. Keep hostname validation on and review renewal before April 2031. |
| K14 | Supplied postgres owner bypasses RLS. | Restricted runtime provisioned. Live RLS and pooled reuse passed. Keep the owner for maintenance only. |
| K15 | Expired and revoked evaluations remain stored. | Define an approved retention process before public use. No cleanup job in this phase. |
| K16 | Limits are process-local and refresh sharing is per tab. | Review proxy trust, distributed throttling and concurrent tab refresh before scaling. |
| K17 | No live token expiration cycle was tested. Expiry and refresh paths have simulated coverage. | Open. With an authorized test account, allow natural access expiry and check renewal and retry without recording credentials or changing provider settings. |
| K18 | Straight-line travel and zero baseline delivery charges are simulations. | Expose estimates as such. Recheck policy before checkout. |
| K19 | Post-query filtering and sorting scale with city size. | Current city has at most 500 dishes in the fixture. Measure larger snapshots before changing pagination. |
| K20 | Registered commerce HTTP tests inject verification and storage. Earlier owner browser checks covered account and profile flows only. | Live registered commerce remains unverified. Use a consenting owner session to check the six catalogue routes without logging credentials. Earlier live commerce checks used evaluation bearers. |
| K21 | Resolved for keyed cart writes and placement in Phase 5B. Concurrent ADD, placement replay and independent process reuse verified against hosted storage. | P5B-002 review confirmed owner and operation scope across all five cart mutations and placement. Repeat the original key and payload while valid. Without a key, ADD can increment twice unless the original expectedVersion is supplied. A consumed confirmation still blocks duplicate purchase. |
| K22 | Registered browser/cookie cart **retrieval (`GET /api/cart`) and `POST /api/cart/items` ADD** were genuinely owner-verified in `P6B2C-002` (`D2114` × 8 = INR `2,176`). | Other registered cookie cart mutations (`PATCH`, `DELETE`, `replace`, `clear`) remain covered by automated/mocked tests only until Phase 8 UI integration. |
| K23 | **Registered-user browser high-value approval (`/approve`) is genuinely owner-verified (`P6B2C-002`)** (reject preserving cart, fresh password reauth, `POST /api/orders` `200 PLACED`, auto-clear, replay rejected, empty `/approve` on refresh). **Evaluation bearer-only MCP clients remain strictly fail-closed above INR `2,000`.** | Future external bearer high-value completion requires reviewed registered-user MCP delegation / passkey pairing (`DEC-070`, `DEC-090`). Zero evaluator bypasses. |
| K24 | Expired replay rows, invalid previews and synthetic purchases persist. | Expired keys conflict. Decide retention separately for expired replay results and synthetic purchases before deployment. No cleanup job runs. |
| K25 | Pre-5C historical Phase 5B `PLACED` orders (3 rows) are intentionally left unscheduled (`nextStatus = NULL`, `nextTransitionAt = NULL`). | Preserves historical Phase 5B evidence without unintended writes on boot. Legacy orders remain trackable (`simulatorScheduled: false`) and cancellable. |
| K26 | Resolved for a live isolated test order. Antigravity originally observed cooperating workers. Codex held a row lock across backend exit and every deadline, then confirmed that the replacement process wrote all four transitions. | The shared database still had another worker. It could not advance the locked purchase. Five unique events, no skipped stages. See [restart evidence](TESTING.md). |
| K27 | Open. The owner and both agents exercised live evaluation bearer tracking and cancellation. | Registered cookie tracking and cancellation have injected provider and storage coverage only. A consenting registered session is still required for live verification. |
| K28 | All **8** required production MCP tools are registered, still evaluation bearer-only. | Full OAuth and registered access need reviewed resource-specific authorization. DEC-053 external high-value completion remains blocked pending 6B-2C. |
| K29 | Inspector `2.20.0` requires Node `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1` (global is `22.23.2`). Public TLS and unrelated external clients were not run. | Official SDK v2 client tests passed across Codex, owner and Antigravity. Owner verified **Inspector v1.0.9 browser UI** (4 tools, EOL `2027-01-01`) and **Inspector v2.20.0 browser UI** (6 tools, Scenarios A–J, `2025-11-25`). Antigravity verified **Inspector v2.20.0 CLI** for all **8** tools (`--strict` exit `0`, `0 errors, 8 warnings across 2 tools`, `0` warnings on `track_order`/`cancel_order`, live tracking/cancel/cross-user/repeat) on isolated SHA-256-verified Node `v22.24.0` (`DEC-076`, `DEC-083`). `K29` remains open for owner **Inspector v2.20.0 browser UI** 8-tool check, **public TLS**, and **unrelated external clients**. See [MCP.md](MCP.md). |
| K30 | Owner combined avg across 2 runs: `search_restaurants` `3.236s`, `get_menu` `3.177s`, `add_to_cart` `5.461s`, `view_cart` `4.931s` (`16.805s` sequential sum). Causes: `6` sequential RTTs in `store.evaluation`, `4` redundant `loadProfile()` RTTs before cart ops, and `getOrCreateCart` re-acquiring lock `2` (`2` RTTs on empty cart) against `~178–252 ms` Frankfurt RTT. Quotas are per process and peer. | Documented Phase 6D optimization targets (`DEC-071`, `DEC-076`). Zero unsafe caching; preserve lock order, immediate revocation and RLS. Configure trusted TLS edge and rate policy before deployment. |

### P6B2A-001 follow-up

- K29 remains open for the v2 browser and public TLS. Inspector v2.20.0 CLI passed all six on loopback. The strict listing emitted eight nullable type warnings on existing cart results and none on checkout. Phase 7 should test nullable union conversion in a provider adapter while preserving historical cart and replay values.
- K30 remains open. [Checkout measurements](TESTING.md#k30-timing-samples) include the two contending placements. The original pair was timed together by call name, so individual winner latency cannot be inferred. Carry forward the Phase 6D round-trip analysis. No auth cache or lock relaxation.
- K24 includes three additional retained synthetic purchases from `P6B2A-001` (all `10` Codex credentials revoked), `2` synthetic purchases from owner `46167` testing (`test:mcp:checkout` + Inspector v2.20.0 browser UI; manual browser token revocation not separately confirmed), and `1` synthetic purchase from `P6B2A-002` `46168` verification (`21/21` tokens revoked). Earlier unrevoked credentials (`7`) remain outside cleanup scope.

### P6B2A-002 follow-up · Google Antigravity · 2026-12-25

- `K29` updated: owner verified **MCP Inspector v2.20.0 browser UI** (`http://localhost:46167/mcp`, Streamable HTTP, `2025-11-25`, Scenarios A–J). Note for external hosts: Inspector v2 attempts OAuth dynamic client registration first (HTTP `404` because OAuth is not implemented on this bearer-only server); configure `Authorization: Bearer <token>` in per-server settings. `K29` stays open for public TLS and unrelated external clients.
- Exact eight `--strict` warnings re-confirmed directly on `46168`: `add_to_cart` and `view_cart` each warn on `outputSchema.properties.restaurant.anyOf[0].properties.{name,isOpen}` and `outputSchema.properties.items.items.properties.{name,jainFriendly}`. Zero warnings on `search_restaurants`, `get_menu`, `preview_order`, and `place_order`. Legal JSON Schema 2020-12; defer conversion to Phase 7 Gemini adapter testing so replay contracts stay unchanged (`DEC-081`).
- `K30` owner checkout timings on `46167` recorded in [TESTING.md](TESTING.md#owner-performed-verification-46167). No unsafe caching or lock changes applied.
- Minor observation: `cartResult()` empty-cart and null-subtotal text fixed (`DEC-081`). `search_restaurants` still formats singular matches as `"1 matches"`; left untouched outside checkout scope.

### P6B2B-001 follow-up · Google Antigravity · 2026-12-25

- `K24`: `4` additional synthetic INR `272` purchases retained from `P6B2B-001` (`10/10` revoked) and `2` from owner's `P6B2B-002` `test:mcp:lifecycle -- 46170` run (`2/2` revoked, `0` leftovers from earlier interrupted terminal attempts). Hosted total: `26` orders, `7` pre-existing unrevoked tokens (`5` unexpired, `2` expired — untouched).
- `K29`: Inspector v2.20.0 CLI confirmed **`0 errors, 8 warnings across 2 tools`** across all 8 tools (`0` new warnings on `track_order`/`cancel_order`). Owner Inspector browser verification of `track_order`/`cancel_order`, public HTTPS deployment, and unrelated external assistant interoperability remain open.
- `K30` samples (`46170`, `SIMULATOR_ENABLED=true`): Antigravity `track_order` mean `3.24 s` (`n=4`), `track_order_poll` mean `3.28 s` (`n=13`), `cancel_order_race` mean `5.62 s` (`n=2`), `cancel_order_replay` `3.32 s` (`n=1`), `cancel_order_rejected` mean `3.20 s` (`n=4`). Owner `46170` timings recorded in [TESTING.md](TESTING.md#owner-performed-verification-46170). Still deferred to Phase 6D; zero unsafe caching added.

### P6B2C-001 follow-up · Google Antigravity · 2026-12-25

- `K24`: `1` additional synthetic INR `272` purchase from `46171` `test:mcp:checkout` (`5/5` tokens revoked; hosted total: `27` orders, `197` issued / `190` revoked, `7` pre-existing unrevoked untouched).
- `K23`: Registered-user `/approve` browser flow implemented and unit/API-verified (mocked Supabase provider); live real-Supabase browser verification awaits owner, and evaluation bearer-only MCP clients remain fail-closed above INR `2,000`.

### P6B2C-002 follow-up · Google Antigravity · 2026-12-25

- `K22` narrowed: owner genuinely verified registered cookie `GET /api/cart` and `POST /api/cart/items` ADD (`PATCH`/`DELETE`/`replace`/`clear` remain automated/mocked only).
- `K23` updated: owner genuinely verified registered-user `/approve` end-to-end with real Supabase account. External evaluation-bearer high-value approval remains fail-closed.
- `K31` (resolved in `P6B2C-002`): Duplicate `"IST IST"` display in `/approve` fixed (`DEC-088`).
- `K32` (resolved in `P6B2C-002`): Mismatched city/coordinate `4,360 min` travel estimate blocked via dataset-grounded `50 km` city serviceability check (`DELIVERY_LOCATION_UNSERVICEABLE`, `DEC-089`). Future Phase 8 can add user-friendly map picker / optional geolocation.

### P7A-001 follow-up · Google Antigravity · 2026-12-25

- `K33` (resolved on 2026-12-25 in `P7A-002`/`P7A-003`): Hardened additive migration `20261225000100_mcp_delegations` deployed to hosted Supabase (`8/8` matching LF checksums, SHA-256 `45f0adeaab8363af421b6106d8a161718c8b7295dc826ef5d6dae8a8e5f7a07f`), `client.ts` RLS count updated `11 → 12`, `scripts/verify-runtime.mjs` expanded & passing. Owner genuinely verified live registered-user `POST /api/agent/chat` (`2/2` delegations revoked, `0` active).
- `K34` (open by design until Phase 7B/8): Consequential tools (`place_order`, `cancel_order`) are discovered via MCP `tools/list` but deterministically blocked server-side before hitting `/mcp` until the full interactive confirmation UI/workflow is implemented.
- `K28` updated: Server-side registered-user MCP delegation (`tg_del_`) is deployed, RLS-verified, automated/runtime-test verified, and **owner-verified live with an existing logged-in browser session** (`DEC-090`, `DEC-092`).
- `K30` observed on live Gemini-to-MCP runs: evaluation Hinglish (`46172`) `totalMs: 9278` (`geminiMs: 2859`, `mcpMs: 6419`, `8874` tokens); owner registered Test 1 `totalMs: 11511` (`geminiMs: 3134`, `mcpMs: 6961`, `8432` tokens); owner Test 2 `totalMs: 5166` (`geminiMs: 1629`, `mcpMs: 2397`). Optimization remains deferred to Phase 6D / 7B.
