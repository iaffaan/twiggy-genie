// Reusable durable PostgreSQL conversation restart verification script.
// Proves conversations persist across a hard server kill/restart with persistence="postgres",
// creates ZERO orders, deletes its own test conversations, and GUARANTEES evaluation token
// revocation while the server is still alive (with digest-based DB fallback if HTTP fails).
import process from "node:process";
import console from "node:console";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Pool } from "pg";
import { poolOptions } from "../packages/database/dist/env.js";

const port = Number(process.argv[2] ?? 46180);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Invalid local port");
}
const base = `http://127.0.0.1:${port}`;
const serverEntry = "apps/server/dist/index.js";

function isAlive(child) {
  return Boolean(child && child.exitCode === null && child.signalCode === null);
}

async function waitForHealth(child, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(child)) {
      throw new Error(
        `Server exited prematurely (code=${child.exitCode}, sig=${child.signalCode})`,
      );
    }
    try {
      const res = await globalThis.fetch(`${base}/health`, {
        redirect: "error",
        signal: globalThis.AbortSignal.timeout(2000),
      });
      if (res.status === 200) return;
    } catch {
      // Server still booting.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for server health on port ${port}`);
}

async function startServer() {
  const child = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      SIMULATOR_ENABLED: "false",
    },
    stdio: ["pipe", "ignore", "pipe"],
  });
  let stderrTail = "";
  child.stderr?.on("data", (chunk) => {
    stderrTail = (stderrTail + chunk.toString("utf8")).slice(-1000);
  });
  try {
    await waitForHealth(child);
    return child;
  } catch (error) {
    await stopServer(child, true);
    const reason = stderrTail ? ` (${stderrTail.trim().slice(0, 300)})` : "";
    throw new Error(`${error instanceof Error ? error.message : String(error)}${reason}`, {
      cause: error,
    });
  }
}

async function stopServer(child, force = false) {
  if (!child || !isAlive(child)) return;
  const exited = new Promise((resolve) => {
    child.once("exit", () => resolve());
  });
  child.kill(force ? "SIGKILL" : "SIGTERM");
  const winner = await Promise.race([
    exited.then(() => "exited"),
    sleep(5000).then(() => "timeout"),
  ]);
  if (winner === "timeout" && isAlive(child)) {
    child.kill("SIGKILL");
    await Promise.race([exited, sleep(3000)]);
  }
}

async function api(method, path, token, body, expectedStatus = 200) {
  const res = await globalThis.fetch(base + path, {
    method,
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(30000),
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (res.status !== expectedStatus) {
    throw new Error(`HTTP ${res.status} on ${method} ${path}: ${text.slice(0, 300)}`);
  }
  return expectedStatus === 204 ? undefined : text ? JSON.parse(text) : undefined;
}

async function fallbackRevokeByDigest(rawToken) {
  const hash = createHash("sha256").update(rawToken).digest("hex");
  const pool = new Pool({ ...poolOptions(false), max: 1 });
  const client = await pool.connect();
  try {
    const result = await client.query(
      `UPDATE twiggy.evaluation_tokens SET "revokedAt" = now() WHERE digest = $1 AND "revokedAt" IS NULL`,
      [hash],
    );
    return result.rowCount === 1;
  } finally {
    client.release();
    await pool.end();
  }
}

let activeServer = null;
let token = null;
let tokenRevoked = false;
let postLogoutStatus = null;
let conversationsDeleted = 0;
let createdIds = [];
let primaryError = null;
let cleanupError = null;

try {
  // Phase 1: Boot first server and create two PostgreSQL-backed conversations.
  activeServer = await startServer();
  const pid1 = activeServer.pid;

  const minted = await api("POST", "/api/eval/token", null, {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 300,
  });
  token = minted.token;
  if (typeof token !== "string" || !token.startsWith("tg_eval_")) {
    throw new Error("Unexpected evaluation token format");
  }

  const conv1 = await api(
    "POST",
    "/api/agent/conversations",
    token,
    { title: "Restart Check 1" },
    201,
  );
  createdIds.push(conv1.id);
  const conv2 = await api(
    "POST",
    "/api/agent/conversations",
    token,
    { title: "Restart Check 2" },
    201,
  );
  createdIds.push(conv2.id);
  if (conv1.persistence !== "postgres" || conv2.persistence !== "postgres") {
    throw new Error(
      `Expected postgres persistence on create, got ${conv1.persistence}/${conv2.persistence}`,
    );
  }

  // Phase 2: Hard-kill first server to simulate unexpected crash/restart.
  await stopServer(activeServer, true);
  activeServer = null;

  // Phase 3: Boot replacement server and verify durable PostgreSQL persistence.
  activeServer = await startServer();
  const pid2 = activeServer.pid;

  const listed = await api("GET", "/api/agent/conversations", token, undefined, 200);
  const foundIds = new Set((listed.items ?? []).map((item) => item.id));
  if (!foundIds.has(conv1.id) || !foundIds.has(conv2.id)) {
    throw new Error("Conversations missing from list after hard restart");
  }
  for (const item of listed.items ?? []) {
    if (createdIds.includes(item.id) && item.persistence !== "postgres") {
      throw new Error(`Expected postgres persistence in list, got ${item.persistence}`);
    }
  }
  for (const id of createdIds) {
    const detail = await api("GET", `/api/agent/conversations/${id}`, token, undefined, 200);
    if (detail.persistence !== "postgres") {
      throw new Error(`Expected postgres persistence on detail, got ${detail.persistence}`);
    }
  }

  const orders = await api("GET", "/api/orders?page=1&limit=10", token, undefined, 200);
  if ((orders.items ?? []).length !== 0) {
    throw new Error("SAFETY FAILURE: order created during restart verification");
  }

  // Delete test conversations while PID 2 is still alive.
  for (const id of [...createdIds]) {
    await api("DELETE", `/api/agent/conversations/${id}`, token, undefined, 204);
    createdIds = createdIds.filter((existing) => existing !== id);
    conversationsDeleted += 1;
  }

  console.log(
    JSON.stringify({
      event: "restart_persistence_verified",
      pid1,
      pid2,
      persistence: "postgres",
      listCount: (listed.items ?? []).length,
      conversationsDeleted,
      ordersCreated: 0,
    }),
  );
} catch (error) {
  primaryError = error;
} finally {
  // Always ensure a live server exists before HTTP cleanup (or fall back to digest DB revoke).
  const needsCleanup = createdIds.length > 0 || (token && !tokenRevoked);
  if (needsCleanup && !isAlive(activeServer)) {
    try {
      activeServer = await startServer();
    } catch (bootErr) {
      cleanupError = cleanupError ?? bootErr;
    }
  }

  // Best-effort conversation cleanup before token revocation.
  if (token && createdIds.length > 0 && isAlive(activeServer)) {
    for (const id of [...createdIds]) {
      try {
        await api("DELETE", `/api/agent/conversations/${id}`, token, undefined, 204);
        createdIds = createdIds.filter((existing) => existing !== id);
        conversationsDeleted += 1;
      } catch (err) {
        cleanupError = cleanupError ?? err;
      }
    }
  }

  // Revoke evaluation token while server is STILL running, then prove post-logout 401.
  if (token && !tokenRevoked) {
    if (isAlive(activeServer)) {
      try {
        await api("POST", "/api/auth/logout", token, {}, 204);
        tokenRevoked = true;
        const probe = await globalThis.fetch(`${base}/api/agent/conversations`, {
          method: "GET",
          redirect: "error",
          signal: globalThis.AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${token}` },
        });
        postLogoutStatus = probe.status;
        if (probe.status !== 401) {
          cleanupError =
            cleanupError ?? new Error(`Expected post-logout HTTP 401, got ${probe.status}`);
        }
      } catch (httpErr) {
        cleanupError = cleanupError ?? httpErr;
      }
    }
    if (!tokenRevoked) {
      try {
        const dbRevoked = await fallbackRevokeByDigest(token);
        if (dbRevoked) {
          tokenRevoked = true;
          console.error(
            "WARN: HTTP logout failed; revoked synthetic token via DB digest fallback.",
          );
        } else {
          cleanupError = new Error(
            "CRITICAL: Failed to revoke synthetic evaluation token via HTTP and DB fallback.",
          );
        }
      } catch (dbErr) {
        cleanupError = dbErr;
      }
    }
  }

  // Only shut down the server AFTER cleanup and revocation finish.
  await stopServer(activeServer, false);

  console.log(
    JSON.stringify({
      event: "restart_cleanup_complete",
      tokenRevoked,
      postLogoutStatus,
      remainingConversations: createdIds.length,
    }),
  );

  if (primaryError || cleanupError || createdIds.length > 0 || (token && !tokenRevoked)) {
    if (primaryError) {
      console.error(
        "FAIL:",
        primaryError instanceof Error ? primaryError.message : String(primaryError),
      );
    }
    if (cleanupError) {
      console.error(
        "CLEANUP_FAIL:",
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
      );
    }
    process.exitCode = 1;
  }
}
