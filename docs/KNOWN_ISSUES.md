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
| K22 | Live Phase 5A cart integration tests used evaluation bearer tokens (`scripts/verify-cart.ps1`). | Registered browser/cookie cart mutations are covered by injected auth/store tests only until Phase 8 UI integration. |
| K23 | Live checkout used evaluation identities. Successful high-value approval used a mock Supabase provider. No trusted UI or external handoff exists. | Bearer-only high-value checkout is blocked. Ordinary host consent cannot prove a human click. Live registered high-value approval remains unverified. Phase 6 must design and test a compatible trusted interaction for external hosts. See [checkout](CHECKOUT.md). |
| K24 | Expired replay rows, invalid previews and synthetic purchases persist. | Expired keys conflict. Decide retention separately for expired replay results and synthetic purchases before deployment. No cleanup job runs. |
| K25 | Pre-5C historical Phase 5B `PLACED` orders (3 rows) are intentionally left unscheduled (`nextStatus = NULL`, `nextTransitionAt = NULL`). | Preserves historical Phase 5B evidence without unintended writes on boot. Legacy orders remain trackable (`simulatorScheduled: false`) and cancellable. |
| K26 | Resolved for a live isolated test order. Antigravity originally observed cooperating workers. Codex held a row lock across backend exit and every deadline, then confirmed that the replacement process wrote all four transitions. | The shared database still had another worker. It could not advance the locked purchase. Five unique events, no skipped stages. See [restart evidence](TESTING.md). |
| K27 | Open. The owner and both agents exercised live evaluation bearer tracking and cancellation. | Registered cookie tracking and cancellation have injected provider and storage coverage only. A consenting registered session is still required for live verification. |
