import { inspect } from "./inspect.js";
import { migrate } from "./migrate.js";
import { loadDataset } from "./validate-dataset.js";
async function main() {
  const command = process.argv[2];
  if (command === "seed" || command === "verify")
    return (await import("./catalogue.js")).runCatalogue(command === "seed");
  if (command === "check") return inspect();
  if (command === "validate") return loadDataset();
  if (command === "deploy") loadDataset();
  if (command === "deploy" || command === "status" || command === "studio") return migrate(command);
  throw new Error("Unknown command");
}
main().catch((error: unknown) => {
  const code = error instanceof Error && "code" in error ? String(error.code) : "";
  console.error(
    "Database command failed.",
    /^(?:P\d{4}|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|SELF_SIGNED_CERT_IN_CHAIN|28P01|42501)$/.test(code)
      ? code
      : "Check input, access and schema.",
  );
  process.exitCode = 1;
});
