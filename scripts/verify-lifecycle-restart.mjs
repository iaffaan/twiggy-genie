import { URL } from "node:url";
// Run after build. One evaluation order persists. No global worker or privileged login.
import { fork } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import process from "node:process";
import console from "node:console";
import pg from "pg";
import { poolOptions } from "../packages/database/dist/env.js";
import { database, disconnect } from "@twiggy/database";
import { advanceBatch, createOrderSimulator } from "@twiggy/commerce";
import { startServer } from "../apps/server/dist/runtime.js";

const host = "127.0.0.1";
const stages = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const offsets = [0, 20, 25, 30, 35];
function check(ok) {
  if (!ok) throw new Error("Verification mismatch");
}
async function childMain() {
  const [{ port, owner, id }] = await once(process, "message");
  let instance, worker;
  const env = { PORT: String(port), SIMULATOR_ENABLED: "true" };
  function boot(advance) {
    instance = startServer(
      env,
      (options) => {
        worker = createOrderSimulator({ ...options, advance });
        return worker;
      },
      host,
    );
    return once(instance.server, "listening");
  }
  // A fresh evaluation owner is unknown before issuance. Never start an unscoped poll.
  if (!id) {
    await boot(async () => []);
  } else {
    // Queue behind the guardian and retain the same row lock for the startup catch-up passes.
    // The production scheduler, queries, definer and event writes run unchanged.
    const recovered = await database().$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('twiggy.owner',${owner},true)`;
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`;
        let first = true;
        await boot(async (params) => {
          if (first) {
            first = false;
            process.send({ waiting: pid });
            const rows =
              await tx.$queryRaw`SELECT status::text FROM twiggy.orders WHERE id=${id}::uuid AND owner=${owner}::uuid FOR UPDATE`;
            check(rows.length === 1 && rows[0].status === "PLACED");
          }
          return advanceBatch(tx, params);
        });
        const transitions = await worker.tick();
        await worker.stop();
        check(
          transitions.length === 4 &&
            transitions.every((t, i) => t.orderId === id && t.newStatus === stages[i + 1]),
        );
        return transitions.length;
      },
      { timeout: 45000 },
    );
    check(recovered === 4);
  }
  process.once("message", async () => {
    await instance.shutdown();
    process.disconnect();
  });
  process.send({ ready: true });
}

async function verify() {
  const port = Number(process.argv[2] ?? 46159);
  check(Number.isInteger(port) && port >= 1024 && port <= 65535);
  const guard = new pg.Client(poolOptions(true));
  let child,
    token,
    placed = false,
    stage = "boot",
    locked = false;
  const start = (owner, id) => {
    child = fork(new URL(import.meta.url), ["child"], {
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env: {
        ...process.env,
        SIMULATOR_ACCEPTED_SECONDS: "20",
        SIMULATOR_PREPARING_SECONDS: "25",
        SIMULATOR_OUT_FOR_DELIVERY_SECONDS: "30",
        SIMULATOR_DELIVERED_SECONDS: "35",
      },
    });
    child.send({ port, owner, id });
  };
  async function message() {
    const signal = globalThis.AbortSignal.timeout(60000);
    const [data] = await once(child, "message", { signal });
    check(!data.failed);
    return data;
  }
  async function stop() {
    const done = once(child, "exit", { signal: globalThis.AbortSignal.timeout(30000) });
    child.send("stop");
    const [code] = await done;
    child = undefined;
    check(code === 0);
  }
  async function api(path, body, expected = 200) {
    const res = await globalThis.fetch("http://" + host + ":" + port + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: body && JSON.stringify(body),
      redirect: "error",
      signal: globalThis.AbortSignal.timeout(60000),
    });
    check(res.status === expected);
    return expected === 204 ? null : res.json();
  }
  try {
    await guard.connect();
    check(
      (
        await guard.query(
          "SELECT current_user='twiggy_runtime' AND NOT rolbypassrls AS safe FROM pg_roles WHERE rolname=current_user",
        )
      ).rows[0].safe,
    );
    start();
    check((await message()).ready);
    stage = "evaluation checkout";
    token = (
      await api("eval/token", {
        diet: "veg",
        city: "Bengaluru",
        allergens: ["peanut"],
        budget: 500,
      })
    ).token;
    const { id: owner, kind } = await api("auth/me");
    check(kind === "evaluation");
    await api("cart/items", { dishId: "D0618", quantity: 1 });
    const { confirmationId } = await api("orders/preview", {});
    const receipt = await api("orders", { confirmationId });
    placed = true;
    const id = receipt.orderId;
    const path = "orders/" + id;
    stage = "initial state and exclusion";
    await guard.query("BEGIN");
    locked = true;
    await guard.query("SELECT set_config('twiggy.owner',$1,true)", [owner]);
    const lockedRow = await guard.query(
      "SELECT status FROM twiggy.orders WHERE id=$1 AND owner=$2 FOR UPDATE",
      [id, owner],
    );
    check(lockedRow.rows[0]?.status === "PLACED");
    const initial = await api(path + "/tracking");
    check(
      initial.status === "PLACED" && initial.timeline.length === 1 && initial.simulatorScheduled,
    );
    const firstPid = child.pid;
    await stop();
    // Prove the HTTP socket is free and the original process has exited.
    const probe = createServer().listen(port, host);
    await once(probe, "listening");
    probe.close();
    stage = "guarded downtime";
    const observe = async () =>
      (
        await guard.query(
          `SELECT status,extract(epoch from clock_timestamp()-placed)::float8 AS seconds,
    "nextTransitionAt">clock_timestamp() AS before_due,
    (SELECT count(*)::int FROM twiggy.order_events WHERE "orderId"=$1) events
    FROM twiggy.orders WHERE id=$1 AND owner=$2`,
          [id, owner],
        )
      ).rows[0];
    let state = await observe();
    check(state.before_due);
    console.log(
      "Original backend exited before first due time. PLACED, one event, order row locked.",
    );
    for (let i = 0; i < 30 && state.seconds < 36; i++) {
      await delay(2000);
      state = await observe();
      check(state.status === "PLACED" && state.events === 1);
    }
    check(state.seconds >= 36);
    console.log(
      "After all four deadlines, still PLACED with one event. Age in seconds",
      Math.floor(state.seconds),
    );
    stage = "restart and row lock handoff";
    start(owner, id);
    check(child.pid !== firstPid);
    const { waiting } = await message();
    check(Number.isInteger(waiting));
    let blocked = false;
    for (let i = 0; i < 12 && !blocked; i++) {
      blocked = (
        await guard.query("SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked", [waiting])
      ).rows[0].blocked;
      if (!blocked) await delay(100);
    }
    check(blocked);
    await guard.query("ROLLBACK");
    locked = false;
    check((await message()).ready);
    stage = "delivery timeline";
    const track = await api(path + "/tracking");
    check(track.status === "DELIVERED" && track.timeline.length === 5 && !track.simulatorScheduled);
    check(
      track.timeline.every(
        (e, i) =>
          e.status === stages[i] &&
          e.sequence === i + 1 &&
          e.previousStatus === (stages[i - 1] ?? null) &&
          Date.parse(e.timestamp) - Date.parse(receipt.placedAt) === offsets[i] * 1000,
      ),
    );
    check(new Set(track.timeline.map((e) => e.eventId)).size === 5);
    check(isDeepStrictEqual(receipt, await api(path)));
    await api(path + "/cancel", {}, 409);
    console.log(
      "PASS restarted process wrote four transitions. Five unique events in order, DELIVERED, immutable receipt, cancellation denied.",
    );
  } catch {
    console.error("Failed at", stage, "placement acknowledged", placed);
    process.exitCode = 1;
  } finally {
    if (locked)
      await guard.query("ROLLBACK").catch(() => {
        process.exitCode = 1;
      });
    await guard.end();
    if (token) {
      try {
        if (!child?.connected) {
          start();
          check((await message()).ready);
        }
        await api("auth/logout", {}, 204);
        console.log("Temporary bearer revoked");
      } catch {
        console.error("Revocation unverified");
        process.exitCode = 1;
      }
    }
    if (child?.connected) await stop();
  }
}

if (process.argv[2] === "child") {
  childMain().catch(async () => {
    process.send?.({ failed: true });
    await disconnect();
    process.exit(1);
  });
} else {
  verify().catch(() => {
    console.error("Restart check failed");
    process.exitCode = 1;
  });
}
