import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "./generated/client.js";
import { checkSnapshot, type Catalogue } from "./validate-dataset.js";

export type CatalogueTx = {
  restaurant: Pick<Prisma.TransactionClient["restaurant"], "findMany" | "createMany">;
  dish: Pick<Prisma.TransactionClient["dish"], "findMany" | "createMany">;
};

export function missing<T extends { id: string }>(source: T[], existing: T[]) {
  const found = new Map(existing.map((row) => [row.id, row]));
  if (found.size !== existing.length) throw new Error("Duplicate stored ID");
  return source.filter((row) => {
    const saved = found.get(row.id);
    if (!saved) return true;
    if (!isDeepStrictEqual(row, saved)) {
      console.error("Conflicting source ID", row.id);
      throw new Error("Stored fields differ");
    }
    return false;
  });
}
export async function readCatalogue(tx: CatalogueTx, data: Catalogue) {
  const restaurants = await tx.restaurant.findMany({
    where: { id: { in: data.restaurants.map((x) => x.id) } },
  });
  const dishes = await tx.dish.findMany({ where: { id: { in: data.dishes.map((x) => x.id) } } });
  return { restaurants, dishes };
}
export async function verify(tx: CatalogueTx, data: Catalogue) {
  const rows = await readCatalogue(tx, data);
  if (
    missing(data.restaurants, rows.restaurants).length ||
    missing(data.dishes, rows.dishes).length
  )
    throw new Error("Missing records");
  const stats = checkSnapshot(rows);
  const sample = ["R001", "R007", "R013", "R023", "R041", "D0001", "D0010", "D0013"];
  const parents = new Set(rows.restaurants.map((x) => x.id));
  const ids = new Set([...parents, ...rows.dishes.map((x) => x.id)]);
  if (rows.dishes.some((x) => !parents.has(x.restaurant_id)) || !sample.every((id) => ids.has(id)))
    throw new Error("Relationship check failed");
  console.log("Matched all fields including", sample.join(", "), stats);
  return stats;
}
