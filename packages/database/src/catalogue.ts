import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";
import { poolOptions, schema } from "./env.js";
import { seed } from "./seed.js";
import { verify } from "./verify-database.js";
import { loadDataset } from "./validate-dataset.js";
import { inspect } from "./inspect.js";

export async function runCatalogue(write: boolean) {
  const data = loadDataset();
  const { rows } = await inspect();
  if (
    rows.length !== 3 ||
    rows.some(
      (r) =>
        r.kind !== "r" ||
        !r.primary_key ||
        r.public_access ||
        r.anon_access ||
        r.authenticated_access ||
        r.service_access ||
        !r.owned ||
        (r.name !== "_prisma_migrations" &&
          (!r.rls ||
            !r.search_index ||
            (r.name === "dishes" && !r.parent_fk) ||
            !r.backend_insert ||
            r.constraints !== (r.name === "restaurants" ? 5 : 6))),
    )
  )
    throw new Error("Catalogue guard failed");
  const maintenance = new PrismaClient({
    adapter: new PrismaPg(poolOptions(), { schema }),
    log: [],
  });
  try {
    const result = await maintenance.$transaction(
      async (tx) => {
        if (!write) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        if (write) return seed(tx, data);
        return verify(tx, data);
      },
      { isolationLevel: "RepeatableRead", timeout: 90000, maxWait: 12000 },
    );
    console.log(write ? "Import committed" : "Read-only verification passed", result);
  } finally {
    await maintenance.$disconnect();
  }
}
