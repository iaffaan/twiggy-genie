import { defineConfig } from "prisma/config";
import { migrationUrl } from "./src/env.ts";
const mode = process.env.TWIGGY_MIGRATION;
const url =
  mode === "studio" || mode === "1"
    ? migrationUrl(mode === "studio")
    : process.env.TWIGGY_OFFLINE_DATASOURCE;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  ...(url ? { datasource: { url } } : {}),
});
