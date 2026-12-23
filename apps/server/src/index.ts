import { disconnect } from "@twiggy/database";
import { existsSync } from "node:fs";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";

function startupFailure() {
  console.error("API startup failed. Check environment settings and port availability.");
  process.exitCode = 1;
}
function start() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const config = parseEnv(process.env);
  const server = createApp(config).listen(config.PORT, () =>
    console.info(JSON.stringify({ event: "listening", port: config.PORT })),
  );
  server.once("error", startupFailure);
  function shutdown() {
    server.close(() => {
      void disconnect().catch(() => {
        process.exitCode = 1;
      });
    });
    setTimeout(() => server.closeAllConnections(), 10000).unref();
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
try {
  start();
} catch {
  startupFailure();
}
