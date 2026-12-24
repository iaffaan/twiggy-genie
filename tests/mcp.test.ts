import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { z } from "zod";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { listen, connect } from "./mcp-client.js";
import { CartError } from "@twiggy/commerce";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { provider } from "../apps/server/src/auth/provider.js";
import { store } from "../apps/server/src/auth/store.js";
import { digest, newToken, usable } from "../apps/server/src/auth/tokens.js";
import { mcpEndpoint } from "../apps/server/src/mcp/http.js";
import { toolFailure, toolResult, type RegisterTools } from "../apps/server/src/mcp/server.js";
import { startServer } from "../apps/server/src/runtime.js";

const accept = "application/json, text/event-stream";
const ping = { jsonrpc: "2.0", id: 7, method: "ping" };
const initialized = { jsonrpc: "2.0", method: "notifications/initialized" };
const init = (protocolVersion: string) => ({
  ...ping,
  method: "initialize",
  params: { protocolVersion, capabilities: {}, clientInfo: { name: "test", version: "1" } },
});
const config = parseEnv({});
const production = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
].sort();
function fixture(register?: RegisterTools, env = config) {
  const a = newToken(),
    b = newToken(),
    expired = newToken(),
    revoked = newToken();
  const owners = [randomUUID(), randomUUID()];
  const tokens = [a, b, expired, revoked].map(digest);
  const evaluation = vi.fn(async (hash: string) => {
    const i = tokens.indexOf(hash);
    const token = {
      expiresAt: new Date(Date.now() + (i === 2 ? -1000 : 60000)),
      revokedAt: i === 3 ? new Date() : null,
    };
    return i >= 0 && usable(token)
      ? { kind: "evaluation" as const, id: owners[i] ?? randomUUID() }
      : null;
  });
  const verify = vi.fn(async () => null);
  const repo = { ...store, evaluation, profile: vi.fn(async () => null) };
  const app = register
    ? express().all("/mcp", ...mcpEndpoint(env, "0.1.0", repo, register))
    : createApp(env, async () => true, { repo, auth: { ...provider, verify } });
  const http = request(app);
  const post = () => http.post("/mcp").set("Accept", accept).auth(a, { type: "bearer" });
  return { app, http, post, a, b, expired, revoked, evaluation, verify, owners, repo };
}
function events(text: string) {
  return text
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)));
}
it.each(["2025-03-26", "2025-06-18", "2025-11-25", "unknown"])(
  "negotiates initialize for %s and acknowledges notifications",
  async (version) => {
    const { post } = fixture();
    const initResult = await post()
      .send(init(version))
      .expect(200)
      .expect("Content-Type", /text\/event-stream/);
    expect(events(initResult.text)).toEqual([
      {
        id: 7,
        jsonrpc: "2.0",
        result: {
          protocolVersion: version === "unknown" ? "2025-11-25" : version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "twiggy-genie", version: "0.1.0" },
        },
      },
    ]);
    expect(initResult.headers["mcp-session-id"]).toBeUndefined();
    expect((await post().send(initialized).expect(202)).text).toBe("");
  },
);

it("rejects missing, invalid, malformed, expired and revoked bearers, cookie and JWT fallback", async () => {
  const { http, expired, revoked, a, verify, evaluation } = fixture();
  for (const auth of [
    "",
    "Basic bogus",
    "Bearer invalid",
    "Bearer " + newToken(),
    "Bearer " + expired,
    "Bearer " + revoked,
    "Bearer fake.jwt.value",
    "Bearer  " + a,
  ]) {
    const r = http
      .post("/mcp")
      .set("Cookie", "tg_access=" + a)
      .set("Accept", accept);
    if (auth) r.set("Authorization", auth);
    await r
      .send(ping)
      .expect(401)
      .expect("WWW-Authenticate", "Bearer")
      .expect("Cache-Control", "no-store");
  }
  expect(verify).not.toHaveBeenCalled();
  expect(evaluation).toHaveBeenCalledTimes(3);
});
it("authenticates again for subsequent calls even with an MCP session ID", async () => {
  const { post, evaluation, http } = fixture();
  await post().send(init("2025-11-25")).expect(200);
  evaluation.mockResolvedValueOnce(null);
  await post().set("Mcp-Session-Id", "untrusted").send(ping).expect(401);
  await http.post("/mcp").set("Mcp-Session-Id", "untrusted").send(ping).expect(401);
  expect(evaluation).toHaveBeenCalledTimes(2);
});
it("rejects query credentials and avoids sensitive error and request logging", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { a, http, post, evaluation } = fixture();
  const r = await http.post("/mcp").query({ access_token: a }).send(ping).expect(400);
  expect(evaluation).not.toHaveBeenCalled();
  evaluation.mockRejectedValueOnce(new Error("private failure " + a));
  const failure = await post().send(ping).expect(500);
  expect(failure.body.error.code).toBe(-32603);
  await post().send(ping).expect(200);
  const output = JSON.stringify([info.mock.calls, error.mock.calls, r.text, failure.text]);
  expect(output).not.toContain(a);
  expect(output).not.toMatch(/private failure|authorization|stack/i);
  expect(info).toHaveBeenCalled();
});
it("requires authentication for GET and DELETE and refuses session operations", async () => {
  const { http, a } = fixture();
  for (const method of ["get", "delete", "put"] as const) {
    await http[method]("/mcp").expect(401);
    await http[method]("/mcp")
      .auth(a, { type: "bearer" })
      .expect(405)
      .expect("Allow", "POST, OPTIONS");
  }
});
it("distinguishes bad JSON, invalid JSON-RPC, unknown methods and unknown tools", async () => {
  const { post } = fixture();
  expect((await post().type("json").send("{").expect(400)).body.error.code).toBe(-32700);
  expect((await post().send({ invalid: 1 }).expect(400)).body.error.code).toBe(-32600);
  const method = await post()
    .send({ ...ping, method: "absent" })
    .expect(200);
  expect(events(method.text)[0].error.code).toBe(-32601);
  const tool = await post()
    .send({
      ...ping,
      method: "tools/call",
      params: { name: "refund_order", arguments: { userId: randomUUID() } },
    })
    .expect(200);
  expect(events(tool.text)[0].error.code).toBe(-32602);
});
it("validates the protocol header, media types, JSON limit and legacy batch bounds", async () => {
  const { post } = fixture();
  await post().set("MCP-Protocol-Version", "2024-11-05").send(ping).expect(400);
  await post().set("MCP-Protocol-Version", "2026-07-28").send(ping).expect(400);
  await post().set("Accept", "application/json").send(ping).expect(406);
  await post().set("Accept", "text/event-stream;q=0, application/json").send(ping).expect(406);
  await post().type("text").send("test").expect(415);
  await post()
    .send({ x: "a".repeat(16384) })
    .expect(413);
  await post().set("MCP-Protocol-Version", "2025-06-18").send([ping]).expect(400);
  await post().send(Array(9).fill(ping)).expect(400);
  const batch = await post()
    .set("MCP-Protocol-Version", "2025-03-26")
    .send([ping, { ...ping, id: 9 }])
    .expect(200);
  expect(
    events(batch.text)
      .map((item) => item.id)
      .sort(),
  ).toEqual([7, 9]);
});
it("enforces Host and Origin before authentication and ignores forwarded host", async () => {
  const { post, http, evaluation } = fixture();
  await post()
    .set("Host", "rebound.invalid")
    .set("X-Forwarded-Host", "localhost:4000")
    .send(ping)
    .expect(403);
  for (const origin of ["null", "http://localhost:3000.bad.invalid", "https://attacker.invalid"])
    await post().set("Origin", origin).send(ping).expect(403);
  expect(evaluation).not.toHaveBeenCalled();
  await post()
    .set("Origin", config.WEB_ORIGIN)
    .send(ping)
    .expect(200)
    .expect("Access-Control-Allow-Origin", config.WEB_ORIGIN);
  await http
    .options("/mcp")
    .set("Origin", config.WEB_ORIGIN)
    .set("Access-Control-Request-Method", "POST")
    .expect(204);
  const response = await post().send(ping).expect(200);
  expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
});
it("applies configured authority and origin lists and refuses wildcard configuration", async () => {
  for (const env of [
    { MCP_ALLOWED_HOSTS: "*" },
    { MCP_ALLOWED_ORIGINS: "https://*.invalid" },
    { MCP_ALLOWED_HOSTS: "example.invalid/path" },
  ])
    expect(() => parseEnv(env)).toThrow();
  const { post } = fixture(
    undefined,
    parseEnv({
      MCP_ALLOWED_HOSTS: "api.example.invalid",
      MCP_ALLOWED_ORIGINS: "https://app.example.invalid",
    }),
  );
  await post().send(ping).expect(403);
  await post()
    .set("Host", "api.example.invalid")
    .set("Origin", "https://app.example.invalid")
    .send(ping)
    .expect(200);
});
it.each(["auto", "legacy"] as const)(
  "discovers eight typed production tools with the official HTTP client in %s mode",
  async (mode) => {
    const { app, a, evaluation, http } = fixture();
    const client = await connect(await listen(app), a, mode);
    expect(client.getNegotiatedProtocolVersion()).toBe(
      mode === "auto" ? "2026-07-28" : "2025-11-25",
    );
    expect(client.getServerCapabilities()?.tools).toBeDefined();
    const before = evaluation.mock.calls.length;
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(production);
    for (const tool of tools) {
      expect(tool.description?.length).toBeGreaterThan(40);
      expect(tool.annotations).toMatchObject({
        readOnlyHint: ["search_restaurants", "get_menu", "view_cart", "track_order"].includes(
          tool.name,
        ),
        openWorldHint: false,
      });
      for (const schema of [tool.inputSchema, tool.outputSchema]) {
        expect(schema).toMatchObject({ type: "object", additionalProperties: false });
        expect(JSON.stringify(schema)).not.toMatch(/"oneOf"|"\$ref"/);
      }
    }
    const input = (name: string) => tools.find((t) => t.name === name)!.inputSchema;
    expect(input("get_menu").required).toEqual(["restaurantId"]);
    expect(input("add_to_cart").properties).toMatchObject({
      quantity: { type: "integer", minimum: 1, maximum: 50 },
      action: { enum: ["add", "set", "remove", "replace", "clear"] },
    });
    expect(input("search_restaurants").properties).toMatchObject({
      minSpice: { type: "integer", minimum: 0 },
      excludeAllergens: { type: "array" },
    });
    expect(input("view_cart").properties).toEqual({});
    expect(input("preview_order").required ?? []).toEqual([]);
    expect(input("preview_order").properties).toMatchObject({
      expectedVersion: { type: "integer", minimum: 0, maximum: 2147483647 },
    });
    expect(input("place_order").required).toEqual(["confirmationId"]);
    expect(input("place_order").properties).toMatchObject({
      confirmationId: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
      idempotencyKey: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$" },
    });
    const output = (name: string) => tools.find((t) => t.name === name)!.outputSchema!;
    expect(output("preview_order").required).toEqual(
      expect.arrayContaining(["confirmationId", "expiresAt", "requiresHighValueApproval"]),
    );
    expect(output("place_order").required).toEqual(
      expect.arrayContaining(["orderId", "placedAt", "status"]),
    );
    expect(output("place_order").properties).not.toHaveProperty("confirmationId");
    expect(input("track_order").required).toEqual(["orderId"]);
    expect(input("track_order").properties).toMatchObject({
      orderId: { type: "string", format: "uuid" },
    });
    expect(input("cancel_order").required).toEqual(["orderId"]);
    expect(input("cancel_order").properties).toMatchObject({
      orderId: { type: "string", format: "uuid" },
      reason: { type: "string", minLength: 1, maxLength: 300 },
      idempotencyKey: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$" },
    });
    expect(tools.find((t) => t.name === "cancel_order")!.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    });
    expect(output("track_order").required).toEqual(
      expect.arrayContaining([
        "orderId",
        "status",
        "restaurant",
        "delivery",
        "items",
        "timestamps",
        "timeline",
        "cancellationEligible",
        "warnings",
      ]),
    );
    expect(output("track_order").properties).not.toHaveProperty("nextTransitionAt");
    expect(output("cancel_order").required).toEqual(
      expect.arrayContaining([
        "orderId",
        "previousStatus",
        "status",
        "cancelledAt",
        "simulated",
        "message",
      ]),
    );
    expect(evaluation.mock.calls.length).toBeGreaterThan(before);
    await http.get("/health").expect(200);
    await http.get("/api/auth/me").auth(a, { type: "bearer" }).expect(200);
  },
);
it("supports an isolated empty registry", async () => {
  const { app, a } = fixture(() => {});
  expect((await (await connect(await listen(app), a, "auto")).listTools()).tools).toEqual([]);
});
it("keeps simultaneous SDK requests isolated and validates strict test-only tool schemas", async () => {
  const contexts = new Set<string>();
  const { app, a, b, owners, repo } = fixture((server, context) => {
    server.registerTool(
      "fixture_identity",
      {
        inputSchema: z.strictObject({}),
        outputSchema: z.strictObject({ owner: z.uuid() }),
        annotations: { readOnlyHint: true },
      },
      async () => {
        contexts.add(context.requestId);
        await context.loadProfile();
        return toolResult({ owner: context.user.id }, "Fixture");
      },
    );
  });
  const url = await listen(app);
  const pair = await Promise.all([connect(url, a, "legacy"), connect(url, b, "legacy")]);
  const results = await Promise.all(
    pair.map((client) => client.callTool({ name: "fixture_identity", arguments: {} })),
  );
  expect(results.map((r) => r.structuredContent)).toEqual(owners.map((owner) => ({ owner })));
  expect(contexts.size).toBe(2);
  for (const id of owners) expect(repo.profile).toHaveBeenCalledWith({ id, kind: "evaluation" });
  const forged = await pair[0]
    .callTool({
      name: "fixture_identity",
      arguments: { userId: owners[1], profile: { diet: "veg" } },
    })
    .catch(() => null);
  expect(forged === null || forged.isError).toBe(true);
  expect(contexts.size).toBe(2);
});
it("closes each server after a request and signals an interrupted handler", async () => {
  const closed = vi.fn();
  let start!: () => void;
  let abort!: () => void;
  const started = new Promise<void>((resolve) => {
    start = resolve;
  });
  const aborted = new Promise<void>((resolve) => {
    abort = resolve;
  });
  const { app, a } = fixture((server, ctx) => {
    const close = server.close.bind(server);
    server.close = async () => {
      closed();
      await close();
    };
    server.registerTool("wait", { inputSchema: z.strictObject({}) }, async () => {
      ctx.signal.addEventListener("abort", () => abort(), { once: true });
      start();
      await aborted;
      return { content: [] };
    });
  });
  const url = await listen(app);
  const headers = {
    Authorization: "Bearer " + a,
    Accept: accept,
    "Content-Type": "application/json",
  };
  await (await fetch(url, { headers, method: "POST", body: JSON.stringify(ping) })).text();
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
  const count = closed.mock.calls.length;
  const ctrl = new AbortController();
  const work = fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...ping,
      method: "tools/call",
      params: { name: "wait", arguments: {} },
    }),
    signal: ctrl.signal,
  })
    .then((r) => r.text())
    .catch(() => null);
  await started;
  ctrl.abort();
  await Promise.all([work, aborted]);
  await vi.waitFor(() => expect(closed.mock.calls.length).toBeGreaterThan(count));
});
it("translates only safe commerce codes and discards error details", () => {
  expect(toolFailure(new CartError(409, "PRICE_CHANGED", "private")).content[0]?.text).toBe(
    "PRICE_CHANGED",
  );
  expect(JSON.stringify(toolFailure(new Error("private")))).not.toContain("private");
});
it("shuts down the actual shared listener and simulator once", async () => {
  const probe = express().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const addr = probe.address();
  if (!addr || typeof addr === "string") throw new Error("Missing port");
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  const stop = vi.fn(async () => {});
  const start = vi.fn();
  const instance = startServer(
    { PORT: String(addr.port) },
    (options) => ({
      start,
      stop,
      tick: async () => [],
      schedule: options?.schedule ?? {
        acceptedSeconds: 15,
        preparingSeconds: 30,
        outForDeliverySeconds: 60,
        deliveredSeconds: 90,
      },
    }),
    "127.0.0.1",
  );
  try {
    await once(instance.server, "listening");
    const res = await fetch("http://127.0.0.1:" + addr.port + "/mcp", { method: "POST" });
    expect(res.status).toBe(401);
  } finally {
    await Promise.all([instance.shutdown(), instance.shutdown()]);
  }
  expect(instance.server.listening).toBe(false);
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
});

it("requires matching modern envelope metadata and returns protocol-specific errors", async () => {
  const { post } = fixture();
  const version = "2026-07-28";
  const modern = (method: string, header = method) =>
    post()
      .set("Mcp-Protocol-Version", version)
      .set("Mcp-Method", header)
      .send({
        ...ping,
        method,
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      });
  expect(
    (
      await modern("tools/list")
        .expect("Content-Type", /application\/json/)
        .expect(200)
    ).body.result.tools
      .map((tool: { name: string }) => tool.name)
      .sort(),
  ).toEqual(production);
  expect((await modern("unknown").expect(404)).body.error.code).toBe(-32601);
  expect((await modern("tools/list", "tools/call").expect(400)).body.error.code).toBe(-32020);
});
it("limits repeated unauthenticated traffic before storage access", async () => {
  const { app, evaluation } = fixture();
  const url = await listen(app);
  for (let i = 0; i < 241; i++) {
    const res = await fetch(url, { method: "POST" });
    await res.body?.cancel();
    expect(res.status).toBe(i < 240 ? 401 : 429);
  }
  expect(evaluation).not.toHaveBeenCalled();
}, 20000);
