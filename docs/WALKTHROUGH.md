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
