# Development plan

Phase 1 verified locally on Windows. CI remains unverified. Phase 2 catalogue storage verified against hosted Supabase. Phase 3 implementation and evidence are tracked in [testing](TESTING.md). Phase 4 implements [personalized read endpoints](COMMERCE.md). Phase 5A implements [persistent cart management and deterministic safety](CART.md). Phase 5B implements [preview and placement](CHECKOUT.md). Phase 5C implements [order lifecycle, tracking, cancellation and the persistent simulator](ORDER_LIFECYCLE.md). Each row is a proposed engineering milestone. M and G references follow the [brief](REQUIREMENTS.md). Keep safety tests alongside each feature. Capture evidence before marking a gate verified.

| Phase | Depends on | Tasks | Acceptance and verification |
| --- | --- | --- | --- |
| 0 · Foundation | Original fixtures | Inspect Git and tools, compare exports, establish shared docs | Reproduce report, check links, fixture hashes and working tree |
| 1 · Workspace | 0 and authorization | Resolve compatible versions, create private npm workspaces, strict TS configs, lint and test scripts | Clean install from lockfile, build, typecheck, lint and run smoke tests on Windows and CI |
| 2 · Storage | 1 | Use the [catalogue workflow](DATABASE.md) for Supabase PostgreSQL, Prisma migrations, JSON validation, import and health checks | Migrate empty test DB, seed twice, compare IDs, counts, references and zero spice retention |
| 3 · Identity · M1 | 2 | Express with Supabase Auth, restricted runtime, profile, address and independent temporary evaluation bearers | Exercise four diets, repeated mint, expiry and two-user isolation |
| 4 · Commerce · M2 | 3 | Menu and search filters, availability, distance, ETA and fees | Compare known coordinates, prices, ratings and filter intersections with fixtures |
| 5 · Checkout · M2/M5 | 4 | Cart mutations, preview, confirmations, transactional placement, cancellation and simulator | Reject unsafe or stale actions without writes. Race two placements. Step through every state with a controlled clock (`P5C-002` verified; `K27` live registered-cookie tracking/cancel remains open) |
| 6A / 6B · MCP · M3 | 5 | Official SDK, remote HTTP, schemas, eight tools and [external high-value approval design](CHECKOUT.md) | 6A verified at `P6A-002`; 6B-1 verified at `P6B1-002` (4 tools, `293` tests, owner Inspector v1.0.9 browser UI + Antigravity Inspector v2.20.0 CLI); 6B-2A verified at `P6B2A-002` (6 tools, `315` tests, owner Inspector v2.20.0 browser UI A–J + Antigravity `46168` SDK/REST/CLI; public TLS & other clients remain open under `K29`). 6B-2B and 6B-2C remain pending |
| 7 · Agent · M4 | 6 | Gemini loop over MCP, context, replacement, clarification and explicit approval | Replay multi-turn transcripts and hostile descriptions, inspect tool calls and persisted state |
| 8 · Web · G1 | 7 | Responsive accessible chat, streaming, readable traces, live cart and preview | Playwright checks keyboard, mobile, reconnect and declined approval |
| 9 · Live updates · G2/G3 | 8 | Owner-scoped SSE, preference history and reset | Verify reconnection, no cross-user events and explicit restrictions override memory |
| 10 · Evaluation · M6 | 7–9 | Automate 40 cases, retain redacted evidence, report metrics | Rerun from fresh seed, reconcile per-case totals with README, triage failures |
| 11 · Optional bonus | 10 | Select voice, Hinglish, group links, time or weather recommendations by time and risk | Test chosen features and rerun baseline. Document any deferrals |
| 12 · Audit and deployment | 10 and bonus review | Review access, secrets and dependency risk, deploy web, API and database with rollback plan | Test public HTTPS MCP with real client, verify isolation, streaming, simulator and fresh deployment smoke tests |
| 13 · Submission | 12 | Reconcile docs, actual scores and failure narrative, verify repo visibility and creation timing | Reproduce from clean clone, rehearse walkthrough and verify every submission link |

For each phase record the concrete commands, versions, failures and fixes in the [handoff](HANDOFF.md). Keep proposed behavior distinct from observed execution.

## Phase 6 split

6A covers the [official transport and verification matrix](MCP.md). The server and real client negotiate discovery. 6B-1 delivers four of eight mapped names, strict schemas, authenticated service calls, cart edit variants, safe errors and durable mutation replay. See [traceability](MCP.md#phase-6b-1-requirement-traceability). 6B-2A preserves those interfaces and adds [checkout](MCP.md#checkout-over-mcp). The remaining two tools and independent external approval have separate gates. Test real-host consent, stale and duplicate actions, cross-owner denial and trusted above-threshold completion under DEC-053. DEC-070 is a proposal requiring a security review, especially for temporary identity enrollment. No model claim or evaluator exemption supplies human proof.

| Next checkpoint | Required evidence before completion |
| --- | --- |
| 6B-2B | Map track_order and cancel_order to the existing lifecycle service. Test owner isolation, simulator races, explicit cancellation intent, deadlines and replay via both SDK modes. Preserve six current tools. |
| 6B-2C | Review [pairing and passkey enrollment](MCP.md#dec-053--separate-human-approval-above-inr-2000) for temporary and registered owners. Demonstrate independent approval and safe resume with a real external host, including stale, duplicate, denied, expired and foreign attempts. |
| 6D | Measure authenticated round trips under comparable load before and after each K30 change. Keep immediate revocation, owner locks, digest checks, receipt integrity and RLS. |
