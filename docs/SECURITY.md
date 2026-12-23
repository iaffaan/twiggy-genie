# Security design

M1–M5 define the required protections in the [brief](REQUIREMENTS.md). Local HTTP protections and hosted catalogue controls are implemented. Identity and commerce controls remain proposed.

## Local Phase 1 controls

Express sets Helmet headers, allows the configured browser origin, caps JSON at 16 KiB and returns schema-checked responses. CORS limits browser reads and cannot authenticate a caller. Completion logs contain method, status and duration only. The health check is public and reports process health only. The web bundle exposes the public API origin. Keep all privileged keys and database URLs server-side.

## Hosted catalogue controls

The [catalogue](DATABASE.md) lives in twiggy. The inspected postgres owner has BYPASSRLS. Prisma uses this role through the session pooler. RLS is enabled on both tables, with no policy granting external access. Explicit revocations include PUBLIC, anon, authenticated and service_role. This does not isolate future users of a privileged backend. Keep authorization and owner predicates in application services. Review a restricted role before handling sensitive user data. No credentials or Auth settings were created or changed.

Only the database workspace reads root connection variables. Use the packaged CA and verify the Frankfurt host. Run administrative commands through the sanitized wrappers. Never paste driver logs, raw CLI output or environment values into tickets. Restrict Studio to a trusted workstation. GET /health/db intentionally exposes only binary connectivity state.

## Proposed identity and authorization

See [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts) and [row level security](https://supabase.com/docs/guides/database/postgres/row-level-security). Verify the registered subject in Express, isolate evaluation bearer validation, and map each verified principal to one internal owner. Test role-specific RLS on exposed tables and enforce application ownership even when Prisma uses a privileged role. Verify pooling and per-request identity isolation before relying on database policies.

- Accept signup and login over HTTPS. Prefer Supabase Auth for password handling subject to compatibility checks, generic login errors and throttling. Keep web sessions in secure HTTP-only same-site cookies with origin and CSRF checks for writes. Rotate sessions on login and revoke on logout.
- Validate evaluation profiles explicitly. Create a fresh isolated synthetic user per call and return only the required token field. Limit issuance rates and lifetime, exclude real customer access and keep the evaluator route usable.
- Validate bearer expiry, revocation, audience and scope on every MCP request. Validate HTTP Origin when supplied. Transport session IDs cannot establish identity. Derive owner from credentials and constrain every query, mutation, event subscription and memory lookup by that owner. Test guessed IDs across two users.
- Keep secrets in deployment configuration. Redact headers, addresses, confirmation values and personal data from traces, model context and evaluation artifacts. Bound body size, tool count, quantities, timeouts and retry attempts.

## Policy before any write

Use trusted catalog IDs and current stored profiles. Combine request exclusions with profile exclusions. For veg allow only veg, for Jain require veg and the Jain flag, for eggetarian allow veg and egg, and for nonveg permit all diet types subject to allergies. Check all allergen tags independently, including egg on nonveg items. Reject unknown safety metadata. An empty fixture list represents no declared allergens and cannot establish real kitchen safety.

Validate on add, replacement, quantity change, preview and placement. Require positive integral quantities, consistent restaurant, current availability and valid destination. Recompute prices and charges. Respect explicit caps including fees. Clarify profile budget conflicts before raising a limit. Do not infer consent from a higher spending request.

## Confirmation and replay

Preview returns a short-lived opaque ID and the itemized total, destination, ETA and required approvals. A cart, restriction, destination or price change invalidates it. Require a new affirmative user turn after preview and a separate affirmative step above ₹2,000. At exactly ₹2,000 ordinary confirmation still applies.

In a single transaction verify ownership, expiry, version, approvals and current policy, consume once, insert order and record PLACED. Reject concurrent replays and roll back on failure. No automatic placement retries after ambiguous network failures. Look up existing state first.

A bearer plus a preview ID proves access to the preview. It cannot prove that a human agreed. Genie should bind approval to an authenticated user event outside model arguments. For third-party clients evaluate a user-facing approval link or equivalent trusted interaction and test evaluator compatibility before fixing the protocol. Preserve the required tool contract. A model-supplied boolean alone is insufficient evidence.

## Untrusted content

Allowlist fields returned to the model. Omit free-form descriptions, render any visible text escaped and keep tool schemas and policy outside retrieved data. Never accept an address, authority, status or tool choice from restaurant text. Test the eight [hostile rows](DATASET_ANALYSIS.md) and novel wording. Detection patterns are for auditing only. Verify controls with [negative tests](TESTING.md).
