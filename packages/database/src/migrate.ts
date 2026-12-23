import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { inspect } from "./inspect.js";

export async function migrate(action: "deploy" | "status" | "studio") {
  const { target, rows } = await inspect();
  if (
    !target.postgres_role ||
    (!target.catalogue_schema && target.named_objects !== 0) ||
    (target.catalogue_schema && (rows.length !== 3 || rows.some((row) => !row.owned)))
  )
    throw new Error("Schema conflict");
  if (action === "studio")
    console.log("Starting privileged Studio at http://localhost:5555. Stop with Ctrl+C.");
  const args =
    action === "studio" ? ["studio", "--port", "5555", "--browser", "none"] : ["migrate", action];
  const result = spawnSync(
    process.execPath,
    [createRequire(import.meta.url).resolve("prisma/build/index.js"), ...args],
    {
      cwd: new URL("../", import.meta.url),
      env: {
        ...process.env,
        TWIGGY_MIGRATION: action === "studio" ? "studio" : "1",
        DEBUG: "",
        RUST_LOG: "error",
      },
      encoding: "utf8",
      stdio: "pipe",
      timeout: action === "studio" ? undefined : 120000,
    },
  );
  const output = result.stdout + " " + result.stderr;
  if (result.status !== 0 || (action === "status" && !output.includes("is up to date"))) {
    console.error(
      "Prisma command failed",
      output.match(/\bP\d{4}\b/)?.[0] ?? "Check engine or TLS configuration",
    );
    throw new Error("Migration check failed");
  }
  console.log("Prisma", action, "completed");
}
