import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";

const file = new URL("../../../.env", import.meta.url);
const certificate = new URL("../supabase-ca.crt", import.meta.url);
export const schema = "twiggy";

export function setting(key: string) {
  const env = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  return process.env[key] ?? env[key];
}
export function connection(key: "DATABASE_URL" | "DIRECT_URL" | "RUNTIME_DATABASE_URL") {
  const value = setting(key);
  if (!value) throw new Error("Missing database configuration");
  const url = new URL(value);
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !/^aws-\d+-eu-central-1\.pooler\.supabase\.com$/.test(url.hostname) ||
    url.port !== "5432" ||
    url.pathname !== "/postgres" ||
    !url.password ||
    !url.username.includes(".") ||
    url.hash
  )
    throw new Error("Unexpected database target");
  for (const [name, v] of url.searchParams) {
    if (!(
      (name === "sslmode" && ["require", "verify-full"].includes(v)) ||
      (name === "schema" && [schema, "public"].includes(v))
    ))
      throw new Error("Unexpected connection option");
  }
  url.search = "";
  return url;
}
export function migrationUrl(studio = false) {
  const direct = connection("DIRECT_URL");
  const runtime = connection("DATABASE_URL");
  if (direct.host !== runtime.host || direct.username !== runtime.username)
    throw new Error("Database targets disagree");
  direct.searchParams.set("schema", schema);
  direct.searchParams.set("sslmode", "require");
  direct.searchParams.set("sslaccept", "strict");
  direct.searchParams.set(studio ? "sslrootcert" : "sslcert", fileURLToPath(certificate));
  return direct.href;
}
export function poolOptions(runtime = false) {
  const url = connection(runtime ? "RUNTIME_DATABASE_URL" : "DATABASE_URL");
  if (runtime && !/^twiggy_runtime\.[a-z0-9]+$/.test(url.username))
    throw new Error("Restricted login required");
  return {
    host: url.hostname,
    port: Number(url.port),
    database: "postgres",
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: { rejectUnauthorized: true, ca: readFileSync(certificate, "utf8") },
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
    statement_timeout: 15000,
  };
}
