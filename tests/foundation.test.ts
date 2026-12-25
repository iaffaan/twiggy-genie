import { readFileSync } from "node:fs";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { apiErrorSchema, healthSchema } from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { getHealth } from "../apps/web/src/lib/health.js";
const origin = "https://twiggy.example";
const config = parseEnv({
  NODE_ENV: "production",
  PORT: "4555",
  WEB_ORIGIN: origin,
  SUPABASE_SECRET_KEY: "private-marker",
});
const app = createApp(config);

it("initializes independent apps without binding a fixed port", async () => {
  const other = createApp(parseEnv({}));
  expect(other).not.toBe(app);
  await request(other)
    .get("/health")
    .set("Origin", "http://localhost:3000")
    .expect("Access-Control-Allow-Origin", "http://localhost:3000");
});
it("returns fresh, versioned health with security headers", async () => {
  const before = Date.now();
  const result = await request(app)
    .get("/health")
    .expect(200)
    .expect("Content-Type", /json/)
    .expect("X-Content-Type-Options", "nosniff");
  const health = healthSchema.parse(result.body);
  expect(Date.parse(health.timestamp)).toBeGreaterThanOrEqual(before);
  expect(Date.parse(health.timestamp)).toBeLessThanOrEqual(Date.now());
  expect(health.version).toBe(JSON.parse(readFileSync("apps/server/package.json", "utf8")).version);
  expect(result.headers).not.toHaveProperty("x-powered-by");
});
it("returns a safe 404 without reflecting query values or credentials", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const result = await request(app)
      .get("/missing?q=private-marker")
      .set("Authorization", "private-marker")
      .expect(404);
    expect(apiErrorSchema.parse(result.body).error.code).toBe("NOT_FOUND");
    expect(result.text + JSON.stringify(log.mock.calls)).not.toContain("private-marker");
    expect(JSON.parse(log.mock.calls[0]?.[0])).toMatchObject({ status: 404, method: "GET" });
  } finally {
    log.mockRestore();
  }
});
it("maps parser errors without exposing the body or stack", async () => {
  const result = await request(app)
    .post("/health")
    .type("json")
    .send("{private-marker")
    .expect(400);
  expect(apiErrorSchema.parse(result.body).error.code).toBe("INVALID_JSON");
  expect(result.text).not.toMatch(/private-marker|SyntaxError|stack/);
});
it("accepts valid config and strips unrelated values", () => {
  expect(config).toEqual({
    NODE_ENV: "production",
    PORT: 4555,
    TRUST_PROXY: false,
    WEB_ORIGIN: origin,
  });
  expect(parseEnv({}).PORT).toBe(4000);
  expect(parseEnv({ TRUST_PROXY: "1" }).TRUST_PROXY).toBe(1);
  expect(parseEnv({ TRUST_PROXY: "true" }).TRUST_PROXY).toBe(true);
  expect(parseEnv({ TRUST_PROXY: "false" }).TRUST_PROXY).toBe(false);
});
it.each([
  { PORT: "0" },
  { PORT: "65536" },
  { PORT: "1.5" },
  { TRUST_PROXY: "0" },
  { TRUST_PROXY: "yes" },
  { WEB_ORIGIN: "*" },
  { WEB_ORIGIN: "https://example.org/path" },
  { NODE_ENV: "unknown" },
])("rejects %o", (env) => {
  expect(() => parseEnv(env)).toThrow();
});
it("allows only configured browser origins", async () => {
  await request(app)
    .options("/health")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "GET")
    .expect(204)
    .expect("Access-Control-Allow-Origin", origin);
  const denied = await request(app)
    .get("/health")
    .set("Origin", origin + ".evil.example")
    .expect(200);
  expect(denied.headers).not.toHaveProperty("access-control-allow-origin");
});
it("rejects invalid timestamps and extra error fields", () => {
  expect(
    healthSchema.safeParse({
      status: "ok",
      service: "twiggy-api",
      timestamp: "yesterday",
      version: "1",
    }).success,
  ).toBe(false);
  expect(
    apiErrorSchema.safeParse({ error: { code: "BAD", message: "Bad", stack: "oops" } }).success,
  ).toBe(false);
});
it("runs the web client against a live ephemeral Express listener", async () => {
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing port");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://127.0.0.1:" + address.port);
    expect((await getHealth(AbortSignal.timeout(5000))).service).toBe("twiggy-api");
  } finally {
    vi.unstubAllEnvs();
    server.close();
  }
});
