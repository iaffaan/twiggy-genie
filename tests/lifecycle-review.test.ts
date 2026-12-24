import { it, expect, vi } from "vitest";
import { once } from "node:events";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  createOrderSimulator,
  initialTransitionAt,
  type AdvancedOrderTransition,
} from "@twiggy/commerce";
import { formatCustomerTime, customerTimeZone } from "@twiggy/shared";
import { eligible, usable } from "../apps/server/src/auth/tokens.js";
import { failureEvent } from "../apps/server/src/runtime.js";

it("serializes instants across Kolkata midnight while preserving the original UTC value", () => {
  const placed = new Date("2026-12-24T18:29:55.000Z");
  const accepted = initialTransitionAt(placed);
  expect(customerTimeZone).toBe("Asia/Kolkata");
  expect(accepted.toISOString()).toBe("2026-12-24T18:30:10.000Z");
  expect(formatCustomerTime(placed)).toMatch(/24 Dec 2026.*23:59/);
  expect(formatCustomerTime(accepted)).toMatch(/25 Dec 2026.*00:00/);
  expect(formatCustomerTime(accepted, "UTC")).toMatch(/24 Dec 2026.*18:30/);
  expect(placed.toISOString()).toBe("2026-12-24T18:29:55.000Z");
});
it("rejects evaluation identity and token at the same absolute deadline regardless of input offset", () => {
  const expiresAt = new Date("2026-12-25T00:00:00+05:30");
  const deadline = Date.parse("2026-12-24T18:30:00Z");
  for (const t of [deadline - 1, deadline, deadline + 1]) {
    expect(eligible({ active: true, expiresAt }, t)).toBe(t < deadline);
    vi.useFakeTimers({ now: t });
    try {
      expect(usable({ revokedAt: null, expiresAt })).toBe(t < deadline);
    } finally {
      vi.useRealTimers();
    }
  }
});
it("drains an active simulator call without beginning more catch-up passes or leaving a timer", async () => {
  vi.useFakeTimers();
  try {
    let resolve!: (rows: AdvancedOrderTransition[]) => void;
    const advance = vi.fn(
      () =>
        new Promise<AdvancedOrderTransition[]>((done) => {
          resolve = done;
        }),
    );
    const worker = createOrderSimulator({ advance });
    worker.start();
    const stopped = worker.stop();
    resolve([
      {
        orderId: randomUUID(),
        previousStatus: "PLACED",
        newStatus: "ACCEPTED",
        transitionAt: new Date(),
      },
    ]);
    await stopped;
    await vi.advanceTimersByTimeAsync(5000);
    expect(advance).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
it("does not double schedule after a stop/start during an in-flight call", async () => {
  vi.useFakeTimers();
  try {
    const advance = vi.fn(async () => []);
    const worker = createOrderSimulator({ advance });
    worker.start();
    const drained = worker.stop();
    worker.start();
    await drained;
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);
    await worker.stop();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
it("sanitizes configuration and runtime errors separately", () => {
  const err = { code: "private details", message: "private details" };
  expect(failureEvent(err, "configuration")).toMatchObject({
    reason: "INVALID_CONFIGURATION",
    event: "startup_failed",
  });
  expect(failureEvent(err, "server", 4000)).toEqual({
    event: "server_error",
    stage: "server",
    reason: "UNEXPECTED_ERROR",
    port: 4000,
    pid: process.pid,
  });
});
it("reports duplicate binding without starting a second worker or disturbing the incumbent", async () => {
  const server = createServer().listen(0);
  await once(server, "listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("TCP required");
    const result = spawnSync(process.execPath, ["--import", "tsx", "apps/server/src/index.ts"], {
      windowsHide: true,
      encoding: "utf8",
      env: { ...process.env, PORT: String(addr.port), SIMULATOR_ENABLED: "true" },
      timeout: 20000,
    });
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("listening");
    expect(result.stderr).toContain('"reason":"EADDRINUSE"');
    expect(result.stderr).toContain('"stage":"listen"');
    expect(server.listening).toBe(true);
  } finally {
    server.close();
  }
}, 25000);
