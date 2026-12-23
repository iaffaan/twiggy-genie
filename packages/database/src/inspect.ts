import { Client } from "pg";
import { migrationUrl, poolOptions } from "./env.js";
type Target = {
  correct_db: boolean;
  postgres_role: boolean;
  supabase: boolean;
  catalogue_schema: boolean;
  named_objects: number;
  api_roles: number;
};
type Relation = {
  name: string;
  kind: string;
  rls: boolean;
  owned: boolean;
  public_access: boolean;
  anon_access: boolean;
  authenticated_access: boolean;
  service_access: boolean;
  backend_insert: boolean;
  constraints: number;
  primary_key: boolean;
  parent_fk: boolean;
  search_index: boolean;
};
export async function inspect() {
  migrationUrl();
  const client = new Client(poolOptions());
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const {
      rows: [target],
    } =
      await client.query<Target>(`SELECT current_database()='postgres' AS correct_db, current_user='postgres' AS postgres_role,
 rolbypassrls AS bypass_rls,rolsuper AS superuser,
 to_regnamespace('auth') IS NOT NULL AND to_regnamespace('storage') IS NOT NULL AS supabase,
 has_database_privilege(current_database(),'CREATE') AS can_create,
 (SELECT count(*)::int FROM pg_namespace WHERE nspname NOT LIKE 'pg_%') AS schemas,
 (SELECT count(*)::int FROM pg_extension) AS extensions,
 (SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace) AS public_objects,
 to_regnamespace('twiggy') IS NOT NULL AS catalogue_schema,
 (SELECT count(*)::int FROM pg_class WHERE relname IN ('restaurants','dishes','_prisma_migrations')) AS named_objects,
 (SELECT count(*)::int FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')) AS api_roles
 FROM pg_roles WHERE rolname=current_user`);
    console.log(target);
    if (!target?.correct_db || !target.supabase || target.api_roles !== 3)
      throw new Error("Unexpected target");
    const { rows } =
      await client.query<Relation>(`SELECT c.relname AS name,c.relkind AS kind,c.relrowsecurity AS rls,
 EXISTS (SELECT 1 FROM aclexplode(c.relacl) WHERE grantee=0) AS public_access,
 EXISTS (SELECT 1 FROM pg_index WHERE indrelid=c.oid AND indisprimary AND indisvalid) AS primary_key,
 EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=c.oid AND contype='f' AND convalidated
   AND confrelid=to_regclass('twiggy.restaurants')) AS parent_fk,
 EXISTS (SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid=i.indexrelid
   WHERE i.indrelid=c.oid AND i.indisvalid AND idx.relname IN
   ('restaurants_city_is_open_cuisine_idx','dishes_restaurant_id_veg_type_price_idx')) AS search_index,
 pg_get_userbyid(c.relowner)=current_user AS owned,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS anon_access,
 has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS authenticated_access,
 has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS service_access,
 has_table_privilege(current_user,c.oid,'INSERT') AS backend_insert,
 (SELECT count(*)::int FROM pg_constraint WHERE conrelid=c.oid AND convalidated) AS constraints
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='twiggy' AND c.relkind IN ('r','p','v') AND c.relname IN ('restaurants','dishes','_prisma_migrations') ORDER BY name`);
    console.table(rows);
    await client.query("COMMIT");
    return { target, rows };
  } finally {
    await client.end();
  }
}
