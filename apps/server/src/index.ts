import { existsSync } from "node:fs";
import { loadRootEnvFallback } from "./agent/config.js";
import { failureEvent, startServer } from "./runtime.js";

try {
  if (existsSync(".env")) process.loadEnvFile(".env");
  loadRootEnvFallback(process.env);
  const { shutdown } = startServer(process.env);
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  console.error(JSON.stringify(failureEvent(error, "configuration")));
  process.exitCode = 1;
}
