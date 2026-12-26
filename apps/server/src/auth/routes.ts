import { Router, type Request, type Response, type RequestHandler } from "express";
import { parseCookie } from "cookie";
import { rateLimit } from "express-rate-limit";
import {
  isServiceableCityLocation,
  loginSchema,
  signupSchema,
  evaluationSchema,
  patchSchema,
  type Identity,
} from "@twiggy/shared";
import { readServiceRadiusKm } from "@twiggy/commerce";
import type { Config } from "../config/env.js";
import { provider, type Provider } from "./provider.js";
import { store, type Store } from "./store.js";
import {
  delegationDigest,
  delegationPattern,
  delegationStore,
  MCP_AUDIENCE,
  type DelegationStore,
} from "./delegation.js";
import { jwt, opaque, digest, newToken, lifetime } from "./tokens.js";

export type Services = { auth: Provider; repo: Store; delegations?: DelegationStore };
const defaults = { auth: provider, repo: store };
type Context = { user: Identity };
function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}
function unauthorized(res: Response) {
  res.set("WWW-Authenticate", "Bearer");
  fail(res, 401, "UNAUTHORIZED", "Sign in again or provide a valid bearer token.");
}
function limited(res: Response) {
  fail(res, 429, "RATE_LIMIT", "Too many attempts. Try again later.");
}
function limit(max: number) {
  return rateLimit({
    limit: max,
    windowMs: 60000,
    legacyHeaders: false,
    standardHeaders: "draft-7",
    handler: (_req, res) => limited(res),
  });
}
function cookies(req: Request) {
  return parseCookie(req.headers.cookie ?? "");
}
export function readBearerToken(req: Request) {
  if (req.headersDistinct.authorization?.length !== 1) return undefined;
  return /^Bearer ([A-Za-z0-9._-]{1,8192})$/i.exec(req.headers.authorization ?? "")?.[1];
}
// Accept only opaque evaluation bearers. Never fall back to cookies or JWTs.
export async function evaluationIdentity(req: Request, repo: Store = store) {
  const token = readBearerToken(req);
  if (!token || !opaque.test(token)) return null;
  const identity = await repo.evaluation(digest(token));
  return identity?.kind === "evaluation" ? identity : null;
}
// Accept only short-lived, audience-scoped, revocable registered-user MCP delegation tokens.
export async function delegationIdentity(
  req: Request,
  delegations: DelegationStore = delegationStore,
  expectedAudience = MCP_AUDIENCE,
): Promise<Identity | null> {
  const token = readBearerToken(req);
  if (!token || !delegationPattern.test(token)) return null;
  const resolved = await delegations.resolve(delegationDigest(token), expectedAudience);
  if (!resolved || resolved.kind !== "registered") return null;
  return { id: resolved.id, kind: "registered" };
}
// The MCP endpoint accepts opaque evaluation bearers OR server-issued registered-user delegations.
// Raw Supabase JWTs, cookies, and query parameters are ALWAYS rejected.
export async function mcpPrincipal(
  req: Request,
  repo: Store = store,
  delegations: DelegationStore = delegationStore,
): Promise<Identity | null> {
  const token = readBearerToken(req);
  if (!token) return null;
  if (opaque.test(token)) return evaluationIdentity(req, repo);
  if (delegationPattern.test(token)) return delegationIdentity(req, delegations, MCP_AUDIENCE);
  return null;
}

export function authenticate(
  { auth, repo }: Services = defaults,
  allowCookie = false,
): RequestHandler {
  return async (req, res, next) => {
    const token =
      req.headers.authorization !== undefined
        ? readBearerToken(req)
        : allowCookie
          ? cookies(req).tg_access
          : undefined;
    if (!token) return unauthorized(res);
    let user: Identity | null = null;
    if (opaque.test(token) && req.headers.authorization !== undefined)
      user = await evaluationIdentity(req, repo);
    else if (jwt.test(token)) {
      const subject = await auth.verify(token);
      if (subject) user = await repo.registered(subject);
    }
    if (!user) return unauthorized(res);
    res.locals.user = user;
    next();
  };
}

export function identityRoutes(config: Config, services: Services = defaults) {
  const routes = Router();
  const { repo, auth } = services;
  const protect = authenticate(services, true);
  const access = {
    httpOnly: true,
    secure: config.NODE_ENV === "production" || config.WEB_ORIGIN.startsWith("https:"),
    sameSite: "strict" as const,
    path: "/api",
  };
  const refresh = { ...access, path: "/api/auth" };
  function clear(res: Response) {
    res.clearCookie("tg_access", access);
    res.clearCookie("tg_refresh", refresh);
  }
  routes.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    const browserWrite =
      req.method !== "GET" &&
      (req.headers.cookie !== undefined || req.path.startsWith("/auth/")) &&
      req.headers.authorization === undefined;
    if (
      (origin !== undefined && origin !== config.WEB_ORIGIN) ||
      (browserWrite && origin !== config.WEB_ORIGIN)
    )
      return fail(res, 403, "ORIGIN", "Untrusted request origin.");
    next();
  });
  routes.post("/eval/token", limit(120), async (req, res) => {
    const input = evaluationSchema.safeParse(req.body);
    if (!input.success)
      return fail(res, 400, "INVALID_PROFILE", "Check city, diet, allergens and budget.");
    const token = newToken();
    await repo.issue(input.data, digest(token), new Date(Date.now() + lifetime));
    res.status(200).json({ token });
  });
  routes.use("/auth", limit(30));
  routes.post(["/auth/signup", "/auth/login", "/auth/refresh"], async (req, res) => {
    if (req.get("origin") !== config.WEB_ORIGIN)
      return fail(res, 403, "ORIGIN", "Use the configured web application.");
    const signup = req.path === "/auth/signup";
    const renewing = req.path === "/auth/refresh";
    let result;
    if (renewing) {
      const value = cookies(req).tg_refresh;
      result = value ? await auth.refresh(value) : null;
    } else {
      const input = (signup ? signupSchema : loginSchema).safeParse(req.body);
      if (!input.success) return fail(res, 400, "INVALID_INPUT", "Check your email and password.");
      result = signup
        ? await auth.signup(input.data, config.WEB_ORIGIN)
        : await auth.login(input.data);
    }
    if (result === "limited") return limited(res);
    if (result === "confirm") {
      if (signup) return res.status(202).json({ status: "confirmation_required" });
      return fail(res, 403, "EMAIL_CONFIRMATION", "Confirm your email before signing in.");
    }
    if (typeof result === "string")
      return fail(res, 400, "SIGNUP", "Unable to register. Check your details or try signing in.");
    if (!result) {
      if (renewing) clear(res);
      return fail(
        res,
        401,
        "CREDENTIALS",
        renewing ? "Session expired. Please sign in." : "Email or password is incorrect.",
      );
    }
    const subject = await auth.verify(result.access);
    const user = subject && (await repo.registered(subject));
    if (!user) {
      clear(res);
      return unauthorized(res);
    }
    res.cookie("tg_access", result.access, { ...access, maxAge: result.seconds * 1000 });
    res.cookie("tg_refresh", result.refresh, { ...refresh, maxAge: 30 * 86400000 });
    res.json(user);
  });
  routes.post("/auth/logout", async (req, res) => {
    const explicit = req.headers.authorization !== undefined;
    let token = explicit ? readBearerToken(req) : cookies(req).tg_access;
    if (explicit && token && opaque.test(token)) {
      const hash = digest(token);
      if (!(await repo.evaluation(hash))) return unauthorized(res);
      await repo.revoke(hash);
      return res.sendStatus(204);
    }
    if (explicit && token && delegationPattern.test(token)) {
      const activeDelegations = services.delegations ?? delegationStore;
      const hash = delegationDigest(token);
      if (!(await activeDelegations.resolve(hash, MCP_AUDIENCE))) return unauthorized(res);
      await activeDelegations.revoke(hash);
      return res.sendStatus(204);
    }
    if (!explicit) {
      clear(res);
      const value = cookies(req).tg_refresh;
      if (value && (!token || !(await auth.verify(token))))
        token = (await auth.refresh(value))?.access;
    }
    if (!token || !jwt.test(token)) return unauthorized(res);
    // Best-effort revocation of active registered-user MCP delegations before ending session.
    try {
      const subject = await auth.verify(token);
      if (subject) {
        const user = await repo.registered(subject);
        if (user?.kind === "registered") {
          await (services.delegations ?? delegationStore).revokeAllForUser(user.id);
        }
      }
    } catch {
      // Logout must still succeed and clear cookies even if delegation storage is unavailable.
    }
    if (!(await auth.logout(token))) return unauthorized(res);
    res.sendStatus(204);
  });
  routes.get("/auth/me", protect, (_req, res: Response<unknown, Context>) => {
    res.json(res.locals.user);
  });
  routes
    .route("/profile")
    .get(protect, async (_req, res: Response<unknown, Context>) => {
      const result = await repo.profile(res.locals.user);
      if (!result) return unauthorized(res);
      res.json(result);
    })
    .patch(protect, async (req, res: Response<unknown, Context>) => {
      const input = patchSchema.safeParse(req.body);
      if (!input.success)
        return fail(
          res,
          400,
          "INVALID_PROFILE",
          "Check profile fields. Unknown allergens are unsupported.",
        );
      if (input.data.address && res.locals.user.kind === "evaluation")
        return fail(res, 403, "SIMULATED", "Evaluation locations use city reference points.");
      if (input.data.address) {
        const current = input.data.city ? null : await repo.profile(res.locals.user);
        const targetCity =
          input.data.city ?? (current && typeof current !== "string" ? current.city : null);
        if (
          targetCity &&
          !isServiceableCityLocation(targetCity, input.data.address, readServiceRadiusKm())
        ) {
          return fail(
            res,
            422,
            "DELIVERY_LOCATION_UNSERVICEABLE",
            "Delivery coordinates are outside the selected supported city service area.",
          );
        }
      }
      const result = await repo.profile(res.locals.user, input.data);
      if (!result) return unauthorized(res);
      if (result === "unserviceable")
        return fail(
          res,
          422,
          "DELIVERY_LOCATION_UNSERVICEABLE",
          "Delivery coordinates are outside the selected supported city service area.",
        );
      if (result === "city")
        return fail(res, 400, "CITY", "Provide a city and matching delivery address.");
      res.json(result);
    });
  return routes;
}
