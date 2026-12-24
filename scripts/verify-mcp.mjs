// Live test, loopback only. Only --checkout makes a synthetic purchase.
import process from "node:process";
import console from "node:console";
import { performance } from "node:perf_hooks";
import { URL } from "node:url";
import { randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const mode = process.argv[2];
const flagged = mode === "--commerce" || mode === "--checkout" || mode === "--lifecycle";
const port = Number((flagged ? process.argv[3] : mode) ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid local port");
const base = "http://127.0.0.1:" + port;
const endpoint = new URL("/mcp", base);
const issued = new Set();
const clients = [];
const profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 };
const samples = {};
let stage = "health";
function check(ok) {
  if (!ok) throw new Error("Unexpected result");
}
async function timed(name, fn) {
  const start = performance.now();
  const result = await fn();
  (samples[name] ??= []).push(Math.round(performance.now() - start));
  return result;
}
async function api(path, token, body, status = 200) {
  const response = await globalThis.fetch(base + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(45000),
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  check(response.status === status);
  return status === 204 ? undefined : response.json();
}
async function issue(input = profile) {
  const data = await timed("issue", () => api("/api/eval/token", null, input));
  check(typeof data.token === "string" && /^tg_eval_[\w-]{43}$/.test(data.token));
  issued.add(data.token);
  check(Object.keys(data).length === 1);
  return data.token;
}
async function revoke(token) {
  await api("/api/auth/logout", token, {}, 204);
  issued.delete(token);
}
async function denied(token) {
  const response = await globalThis.fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    signal: globalThis.AbortSignal.timeout(45000),
  });
  check(response.status === 401 && response.headers.get("www-authenticate") === "Bearer");
  await response.body?.cancel();
}
async function connect(token, mode, label) {
  const client = new Client(
    { name: "twiggy-live-check", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  clients.push(client);
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: "Bearer " + token }, redirect: "error" },
  });
  await timed(label, () => client.connect(transport, { timeout: 45000 }));
  check(
    client.getNegotiatedProtocolVersion() === (mode === "legacy" ? "2025-11-25" : "2026-07-28"),
  );
  check(
    client.getServerCapabilities()?.tools && client.getServerVersion()?.name === "twiggy-genie",
  );
  return client;
}
async function list(client, label) {
  const { tools } = await timed(label, () =>
    client.listTools({}, { cacheMode: "bypass", timeout: 45000 }),
  );
  check(
    tools
      .map((t) => t.name)
      .sort()
      .join() ===
      "add_to_cart,cancel_order,get_menu,place_order,preview_order,search_restaurants,track_order,view_cart",
  );
  check(
    tools.every(
      (t) => t.description && t.inputSchema.type === "object" && t.outputSchema?.type === "object",
    ),
  );
}
try {
  check((await api("/health")).service === "twiggy-api");
  if (flagged) {
    const verify =
      mode === "--commerce"
        ? (await import("./verify-mcp-commerce.mjs")).verifyCommerce
        : mode === "--checkout"
          ? (await import("./verify-mcp-checkout.mjs")).verifyCheckout
          : (await import("./verify-mcp-lifecycle.mjs")).verifyLifecycle;
    await verify({
      api,
      issue,
      revoke,
      denied,
      connect,
      list,
      timed,
      check,
      stage: (name) => {
        stage = name;
      },
    });
    console.log(
      mode === "--commerce"
        ? "PASS commerce and revocation."
        : mode === "--checkout"
          ? "PASS checkout A–I, one synthetic order and revocation."
          : "PASS lifecycle A–D (all 8 tools), two synthetic orders and revocation.",
      "Milliseconds",
      samples,
    );
  } else {
    stage = "unauthorized requests";
    await denied();
    await denied("tg_eval_" + randomBytes(32).toString("base64url"));
    stage = "temporary evaluation identities";
    const a = await issue(),
      b = await issue();
    check(a !== b);
    stage = "first legacy connection";
    const first = await connect(a, "legacy", "firstLegacyConnect");
    await list(first, "firstList");
    stage = "warm legacy connections and discovery";
    for (let i = 0; i < 2; i++) {
      const extra = await connect(a, "legacy", "warmLegacyConnect");
      await list(extra, "warmList");
    }
    stage = "modern discovery";
    const second = await connect(b, "auto", "modernConnect");
    await list(second, "modernList");
    stage = "independent owners";
    const me = (token) => timed("authenticatedMe", () => api("/api/auth/me", token));
    const left = await me(a),
      right = await me(b);
    check(
      left.kind === "evaluation" &&
        right.kind === "evaluation" &&
        left.id &&
        right.id &&
        left.id !== right.id,
    );
    for (let i = 0; i < 2; i++) {
      await Promise.all([list(first, "concurrentLegacy"), list(second, "concurrentModern")]);
      check((await timed("dbHealth", () => api("/health/db"))).status === "ok");
    }
    stage = "revocation isolation";
    await revoke(a);
    await denied(a);
    await list(second, "survivingList");
    check((await me(b)).id === right.id);
    await revoke(b);
    await denied(b);
    console.log(
      "PASS two identities, 2025 initialization, 2026 discovery, eight tools, concurrent access and independent revocation. Milliseconds",
      samples,
    );
  }
} catch {
  console.error("MCP verification failed at", stage);
  process.exitCode = 1;
} finally {
  for (const client of clients)
    try {
      await client.close();
    } catch {
      process.exitCode = 1;
    }
  for (const token of issued)
    try {
      await revoke(token);
    } catch {
      process.exitCode = 1;
    }
  if (issued.size) console.error("Temporary credential revocation unverified");
  else console.log("No outstanding issued tokens");
}
