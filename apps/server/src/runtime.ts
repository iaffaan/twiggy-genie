import type { Server } from "node:http";
import { createOrderSimulator, readSimulatorConfig, type OrderSimulator } from "@twiggy/commerce";
import { disconnect } from "@twiggy/database";
import { readAgentConfig } from "./agent/config.js";
import { createHybridConversationStore } from "./agent/conversations.js";
import { createAgentService } from "./agent/service.js";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";

export function failureEvent(
  error: unknown,
  stage: "configuration" | "listen" | "server" | "shutdown",
  port?: number,
) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  const reason =
    stage === "configuration"
      ? "INVALID_CONFIGURATION"
      : typeof code === "string" && ["EADDRINUSE", "EACCES", "EADDRNOTAVAIL"].includes(code)
        ? code
        : "UNEXPECTED_ERROR";
  return {
    event: stage === "listen" || stage === "configuration" ? "startup_failed" : "server_error",
    stage,
    reason,
    port,
    pid: process.pid,
  };
}

export function startServer(
  env: NodeJS.ProcessEnv,
  makeWorker = createOrderSimulator,
  host?: string,
) {
  const config = parseEnv(env);
  const settings = readSimulatorConfig(env);
  let worker: OrderSimulator | undefined;
  if (settings.enabled)
    worker = makeWorker({
      ...settings,
      onError: () => console.error(JSON.stringify({ event: "simulator_error", pid: process.pid })),
    });
  let listening = false;
  const agentService = createAgentService(readAgentConfig(env, config.PORT), {
    conversations: createHybridConversationStore(undefined, {
      allowMemoryFallback: config.NODE_ENV !== "production",
    }),
  });
  const server: Server = createApp(
    config,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    agentService,
  ).listen({ port: config.PORT, host });
  // Express 5 also calls its listen callback on bind failure. Only this event proves success.
  server.once("listening", () => {
    listening = true;
    console.info(
      JSON.stringify({
        event: "listening",
        port: config.PORT,
        pid: process.pid,
        simulator: settings.enabled,
      }),
    );
    worker?.start();
  });
  let draining: Promise<void> | undefined;
  async function drain() {
    const timer = setTimeout(() => server.closeAllConnections(), 10000).unref();
    try {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      await Promise.all([closed, worker?.stop()]);
    } finally {
      clearTimeout(timer);
      await disconnect();
    }
  }
  function shutdown() {
    return (draining ??= drain().catch((error) => {
      console.error(JSON.stringify(failureEvent(error, "shutdown", config.PORT)));
      process.exitCode = 1;
    }));
  }
  server.on("error", (error) => {
    console.error(
      JSON.stringify(failureEvent(error, listening ? "server" : "listen", config.PORT)),
    );
    process.exitCode = 1;
    void shutdown();
  });
  return { server, shutdown };
}
