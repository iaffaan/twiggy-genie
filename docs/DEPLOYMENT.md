# Production Deployment Runbook

This runbook prepares Twiggy Genie (`apps/server` Express API + `apps/web` Next.js frontend + hosted Supabase PostgreSQL) for production deployment. Do **not** commit real secrets into Git or expose backend secrets to `NEXT_PUBLIC_*` variables.

## 1. Prerequisites

- Hosted Supabase PostgreSQL project with all **9** migrations deployed (`npm.cmd run db:migrate:status`) and the catalogue seeded (`120` restaurants, `3,000` dishes).
- Non-superuser restricted runtime login provisioned (`RUNTIME_DATABASE_URL` connecting as `twiggy_runtime` with RLS enforced).
- Valid HTTPS domains for:
  - **Web app:** e.g., `https://app.example.com` (`WEB_ORIGIN`)
  - **API & MCP server:** e.g., `https://api.example.com` (`NEXT_PUBLIC_API_URL`)
- Google Gemini API key (`GOOGLE_GENERATIVE_AI_API_KEY`) scoped for server-side use only.

## 2. Backend Environment Variables (`apps/server`)

| Variable | Example / Requirement | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables `Secure` cookies and disables in-memory conversation fallback (fail-closed). |
| `PORT` | `4000` (or platform-assigned) | HTTP listener port. |
| `TRUST_PROXY` | `1` | Required behind a single TLS-terminating reverse proxy (Render, Railway, Fly) so rate limiting and `Secure` cookies evaluate the real client IP/protocol. |
| `WEB_ORIGIN` | `https://app.example.com` | Exact HTTPS origin (no trailing slash, no wildcard). Used for CORS and CSRF `Origin` checks. |
| `RUNTIME_DATABASE_URL` | `postgresql://twiggy_runtime:***@...` | Restricted RLS-enforced runtime login only. **Never** use `postgres` / owner credentials here. |
| `SUPABASE_URL` | `https://<project>.supabase.co` | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | `<publishable-anon-key>` | Used server-side for Auth operations; no service-role key required by the runtime API. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | `<secret>` | Server-side only; never exposed to browser bundles, logs, or tool outputs. |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Configurable Gemini model ID. |
| `MCP_ALLOWED_HOSTS` | `api.example.com` | Exact authority host(s) for `/mcp` requests (comma-separated, no wildcards). |
| `MCP_ALLOWED_ORIGINS` | `https://app.example.com` | Exact browser origin(s) permitted on `/mcp` (comma-separated, no wildcards). |
| `MCP_INTERNAL_URL` | `http://127.0.0.1:4000/mcp` | Internal loopback URL used by the Express-hosted Gemini agent when calling `/mcp`. |
| `MAX_SERVICE_RADIUS_KM` | `50` | Optional delivery radius guard (default `50`, range `1..200`). |
| `AGENT_MAX_STEPS` | `6` | Bounded Gemini tool-call steps per turn. |
| `AGENT_TIMEOUT_MS` | `60000` | Bounded agent turn timeout. |
| `MCP_CLIENT_TIMEOUT_MS` | `45000` | Bounded MCP request timeout. |
| `MCP_DELEGATION_TTL_SECONDS` | `300` | Short-lived server-held registered-user delegation TTL. |

> **Note:** Keep `DATABASE_URL` and `DIRECT_URL` (migration/admin credentials) **out** of the deployed runtime API environment. Run migrations and seeds only from a trusted CI/admin shell.

### Build & Start (Backend)

```sh
npm ci
npm run build -w @twiggy/shared && npm run db:build && npm run build -w @twiggy/commerce && npm run build -w @twiggy/server
npm run start -w @twiggy/server
```

- Liveness probe: `GET /health` → `200 { status: "ok", service: "twiggy-api", timestamp, version }`
- Readiness probe: `GET /health/db` → `200 { status: "ok", database: "connected" }` (`503` when unavailable)

## 3. Frontend Environment Variables (`apps/web`)

| Variable | Example / Requirement | Notes |
| --- | --- | --- |
| `API_ORIGIN` | `https://<app>.onrender.com` | **Server-side only** (Vercel). Enables the Next.js `/api/:path*` rewrite in `apps/web/next.config.ts` so browser auth cookies stay same-origin with Render. Strip trailing slash. Leave unset locally. |
| `NEXT_PUBLIC_API_URL` | *(leave unset on Vercel)* | Leave empty/unset in production on Vercel so `buildApiUrl()` in `apps/web/src/lib/account.ts` emits relative `/api/...` URLs. Only set locally (e.g., `http://localhost:4000`) or for non-proxied deployments. |

> **Vercel + Render same-origin cookies (`SameSite=Strict`):** Auth cookies use `HttpOnly`, `Secure`, `SameSite=Strict`. Set `API_ORIGIN=https://<app>.onrender.com` and leave `NEXT_PUBLIC_API_URL` **unset** on Vercel so every browser `fetch()` and SSE stream calls relative `/api/...`, which Next.js proxies to Render server-side. On Render, set `WEB_ORIGIN=https://<app>.vercel.app` and `TRUST_PROXY=1`.

### Build & Start (Frontend)

```sh
npm run build -w @twiggy/web
npm run start -w @twiggy/web
```

`apps/web/next.config.ts` sets `poweredByHeader: false`, `devIndicators: false`, and baseline HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`).

## 4. Supabase Production Checklist

1. **Authentication → URL Configuration:**
   - Set **Site URL** to `https://app.example.com`.
   - Add exact **Redirect URLs**: `https://app.example.com/login`, `https://app.example.com/profile`.
   - Remove unused `http://localhost:3000` redirects if production-only.
2. **Email Confirmation:**
   - Ensure **Confirm Email** is **enabled** (if temporarily disabled during local testing).
3. **Database Security & RLS:**
   - Run `npm run db:migrate:status` (confirm all `9/9` migrations match LF checksums).
   - Run `npm run db:verify` and `npm run test:runtime` against the target environment (confirms `16/16` RLS tables enabled, `twiggy_runtime` cannot bypass RLS, and zero leaked grants to `PUBLIC`, `anon`, `authenticated`, or `service_role`).
4. **Data Integrity:**
   - Confirm original catalogue counts (`120` restaurants, `3,000` dishes) are untouched.

## 5. Post-Deploy Smoke Test Checklist (Zero Stray Orders)

1. `GET https://api.example.com/health` returns `200` with `status: "ok"`.
2. `GET https://api.example.com/health/db` returns `200` with `database: "connected"`.
3. Confirm `X-Powered-By` is absent on both API and web responses; verify `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `X-Frame-Options: DENY`.
4. **Signup & Profile onboarding:** Sign up with email/password, confirm email, sign in, land on `/profile`. Verify **no raw Latitude/Longitude inputs appear**, selecting a city auto-populates valid coordinates, and clicking **"Use my current location"** either shows `"Using exact location"` or falls back gracefully without blocking save.
5. **Chat & Streaming:** Open `/chat`, send a Hinglish/English recommendation request; verify progressive SSE streaming, dark tool pill, and timeline-anchored recommendation cards (`01`, `02`).
6. **Cart Controls:** Add an item, test `+`/`−` stepper, `Remove`, and `Clear` inside `CartPanel` (confirming version updates and inline errors on conflicts).
7. **Checkout Preview & Cancel:** Ask `"Order kar do"`, verify preview card displays readable `Asia/Kolkata` (`IST`) expiry, then click **"Cancel / Don't order"** (confirming preview clears and **zero** live orders are created).
8. **Orders Drawer & SSE:** Open **Orders** in sidebar; verify historical order status & `IST` timeline load cleanly with no leaked `delivery.label` or `nextTransitionAt`.
9. **Preference Memory & Reset:** Open `/profile` → **Taste & Preference Memory**; verify safety precedence notice and (on a test account) confirm **Reset preference memory** clears learned signals without modifying profile diet/allergens/address or order history.
10. **Credential & Hygiene Check:** Verify `GET /api/preferences/memory` returns `401` unauthenticated, `POST /api/auth/login` with a foreign `Origin` returns `403 ORIGIN`, and no active leftover `mcp_delegations` rows remain after requests finish.

## 6. Rollback Plan

- **Web / API:** Re-deploy the previous verified Git commit tag (`1cf70aa` or earlier verified release) via the hosting platform.
- **Database:** Phase 10 introduces **zero** schema changes. No rollback migration is needed for `P10-001`.
- **Secrets:** Rotate `GOOGLE_GENERATIVE_AI_API_KEY` or `RUNTIME_DATABASE_URL` password immediately if suspected compromised; invalidate active `mcp_delegations` by updating `revokedAt = now()` via the admin connection if required.
