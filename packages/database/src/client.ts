import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";
import { poolOptions, schema } from "./env.js";
let client: PrismaClient | undefined;
export function database() {
  return (client ??= new PrismaClient({
    adapter: new PrismaPg(poolOptions(), { schema }),
    log: [],
    errorFormat: "minimal",
  }));
}
export async function disconnect() {
  const active = client;
  client = undefined;
  await active?.$disconnect();
}
let pending: Promise<boolean> | undefined;
export function ping() {
  return (pending ??= probe().finally(() => {
    pending = undefined;
  }));
}
async function probe() {
  const [row] = await database().$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
  return row?.ok === 1;
}
