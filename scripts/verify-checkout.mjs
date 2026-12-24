import process from "node:process";
import console from "node:console";
import { setTimeout } from "node:timers";
import { locked } from "../packages/commerce/dist/checkout/transaction.js";
import { isDeepStrictEqual } from "node:util";
import { once } from "node:events";
import pg from "pg";
import { poolOptions } from "../packages/database/dist/env.js";
import { createApp } from "../apps/server/dist/app.js";
import { parseEnv } from "../apps/server/dist/config/env.js";
import { checkout } from "@twiggy/commerce";
import { disconnect } from "@twiggy/database";
const { fetch, AbortSignal } = globalThis;
const pool = new pg.Pool(poolOptions(true));
const port = Number(process.argv[2]);
const tokens = [];
let stage = "startup",
  server;
function check(ok) {
  if (!ok) throw new Error("Mismatch");
}
async function api(
  token,
  path,
  body,
  expected = 200,
  key,
  method = body ? "POST" : "GET",
  target = port,
) {
  const r = await fetch("http://127.0.0.1:" + target + "/api/" + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }),
      ...(key && { "Idempotency-Key": key }),
    },
    body: body && JSON.stringify(body),
  });
  const data = r.status === 204 ? null : await r.json();
  if (r.status !== expected) {
    console.error("Unexpected HTTP status", r.status, "expected", expected);
    throw new Error("Unexpected status");
  }
  if (path.startsWith("orders")) check(r.headers.get("cache-control") === "no-store");
  return data;
}
async function issue() {
  const { token } = await api(null, "eval/token", {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  tokens.push(token);
  return token;
}
async function counts(id, n) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SELECT set_config('twiggy.owner',$1,true)", [id]);
    const {
      rows: [row],
    } = await client.query(`SELECT (SELECT count(*) FROM twiggy.orders) AS purchases,
 (SELECT count(*) FROM twiggy.order_items) AS items, (SELECT count(*) FROM twiggy.order_events WHERE status='PLACED') AS events`);
    console.log(stage, "orders / lines / PLACED", row.purchases, row.items, row.events);
    check(Object.values(row).every((v) => Number(v) === n));
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}
try {
  const a = await issue(),
    b = await issue();
  const identity = await api(a, "auth/me");
  const { id } = identity;
  check(identity.kind === "evaluation");
  const add = { dishId: "D0618", quantity: 1, expectedVersion: 0 };
  const preview = async () => api(a, "orders/preview", {});
  const change = (quantity) => api(a, "cart/items/D0618", { quantity }, 200, undefined, "PATCH");
  stage = "K empty";
  await api(a, "orders/preview", {}, 422);
  stage = "H concurrent ADD";
  const adds = await Promise.all([1, 2].map(() => api(a, "cart/items", add, 200, "retry")));
  check(adds.every((x) => x.version === 1 && x.total === 272 && x.items[0].quantity === 1));
  await api(a, "cart/items", { ...add, quantity: 2 }, 409, "retry");
  stage = "A B E preview";
  const p = await api(a, "orders/preview", { expectedCartVersion: 1 });
  check(p.total === 272 && p.requiresConfirmation && !p.requiresHighValueApproval);
  const request = { confirmationId: p.confirmationId };
  await api(b, "orders", request, 404);
  await api(a, "orders", {}, 400);
  await counts(id, 0);
  stage = "Rollback after all placement writes";
  const injected = new Error("Abort before commit");
  const rollback = checkout({
    run: (owner, work) =>
      locked(owner, async (tx) => {
        await work(tx);
        throw injected;
      }),
  });
  let aborted = false;
  try {
    await rollback.place(identity, request, "retry");
  } catch (e) {
    aborted = e === injected;
  }
  check(aborted);
  await counts(id, 0);
  const retained = await api(a, "cart");
  check(retained.version === 1 && retained.total === 272);
  stage = "I concurrent checkout";
  const [receipt, retry] = await Promise.all(
    [1, 2].map(() => api(a, "orders", request, 200, "retry")),
  );
  check(
    isDeepStrictEqual(receipt, retry) &&
      receipt.total === 272 &&
      receipt.items[0].unitPrice === 272 &&
      receipt.status === "PLACED",
  );
  await counts(id, 1);
  stage = "A C E receipts";
  const route = "orders/" + receipt.orderId;
  await api(b, route, undefined, 404);
  check(isDeepStrictEqual(receipt, await api(a, route)));
  const empty = await api(a, "cart");
  check(empty.version === 2 && !empty.items.length && empty.total === 0);
  await api(a, "orders", request, 409);
  stage = "H independent process replay";
  server = createApp(
    parseEnv({}),
    undefined,
    undefined,
    undefined,
    undefined,
    checkout({ ttl: 1 }),
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  const isolated = server.address().port;
  check(
    isDeepStrictEqual(receipt, await api(a, "orders", request, 200, "retry", "POST", isolated)),
  );
  check(
    isDeepStrictEqual(adds[0], await api(a, "cart/items", add, 200, "retry", "POST", isolated)),
  );
  stage = "D mutation";
  await api(a, "cart/items", { dishId: "D0618", quantity: 1 });
  const old = await preview();
  await change(2);
  await api(a, "orders", { confirmationId: old.confirmationId }, 409);
  check((await api(a, "cart")).total === 544);
  stage = "F extra approval";
  await change(8);
  const high = await preview();
  check(high.total === 2176 && high.requiresHighValueApproval);
  const highRequest = { confirmationId: high.confirmationId };
  await api(a, "orders", highRequest, 409);
  const proof = await api(a, "orders/confirm", highRequest);
  check(proof.amount === 2176);
  await api(a, "orders/confirm", highRequest, 409);
  await api(
    a,
    "orders/approve",
    { ...highRequest, challengeId: proof.challengeId, amount: 2176 },
    403,
  );
  await api(a, "orders", highRequest, 409);
  stage = "G allergy";
  await change(1);
  const safe = await preview();
  await api(a, "profile", { allergens: ["dairy"] }, 200, undefined, "PATCH");
  check(
    (await api(a, "orders", { confirmationId: safe.confirmationId }, 422)).error.code ===
      "ALLERGEN_CONFLICT",
  );
  await counts(id, 1);
  stage = "J expiration";
  await api(b, "cart/items", add, 200, "retry");
  const short = await api(b, "orders/preview", {}, 200, undefined, "POST", isolated);
  await new Promise((r) => setTimeout(r, 1200));
  check(
    (await api(b, "orders", { confirmationId: short.confirmationId }, 409)).error.code ===
      "CONFIRMATION_EXPIRED",
  );
  await counts((await api(b, "auth/me")).id, 0);
  console.log("A-K passed. One synthetic order. No human approval exercised.");
} catch {
  console.error("Failed at", stage);
  process.exitCode = 1;
} finally {
  for (const token of tokens) {
    try {
      await api(token, "auth/logout", undefined, 204, undefined, "POST");
      await api(token, "orders/preview", {}, 401);
      console.log("Temporary credential revoked");
    } catch {
      console.error("Revocation check failed");
      process.exitCode = 1;
    }
  }
  server?.close();
  await pool.end();
  await disconnect();
}
