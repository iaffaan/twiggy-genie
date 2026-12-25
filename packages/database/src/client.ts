import type { ClientBase } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";
import { poolOptions, schema } from "./env.js";
let client: PrismaClient | undefined;
async function checkRole(client: ClientBase) {
  const {
    rows: [role],
  } = await client.query<{
    safe: boolean;
  }>(`SELECT current_user='twiggy_runtime' AND session_user=current_user
 AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
 AND NOT has_database_privilege(oid,current_database(),'CREATE')
 AND NOT has_schema_privilege(oid,'twiggy','CREATE')
 AND NOT has_schema_privilege(oid,'public','CREATE')
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
 AND NOT EXISTS(SELECT FROM pg_class WHERE relowner=r.oid)
 AND (SELECT count(*) FROM pg_class WHERE relnamespace='twiggy'::regnamespace AND relname IN ('users','user_profiles','addresses','evaluation_tokens','carts','cart_items','order_previews','orders','order_items','order_events','idempotency_records','mcp_delegations','agent_conversations','agent_messages') AND relrowsecurity)=14
 AS safe FROM pg_roles r WHERE rolname=current_user`);
  if (!role?.safe) throw new Error("Unsafe runtime role");
}
export function database() {
  return (client ??= new PrismaClient({
    adapter: new PrismaPg({ ...poolOptions(true), onConnect: checkRole }, { schema }),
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
