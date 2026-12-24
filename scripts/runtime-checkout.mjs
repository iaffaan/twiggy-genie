import { randomBytes, randomUUID } from "node:crypto";

export async function verifyCheckout(client, context, check, a, b, cart) {
  const preview = randomUUID(),
    order = randomUUID(),
    pending = randomUUID();
  const hash = () => randomBytes(32).toString("hex");
  const query = (sql, args) => client.query(sql, args);
  const denied = async (sql, args, expected = "42501") => {
    await query("SAVEPOINT forbidden");
    try {
      await query(sql, args);
    } catch (error) {
      await query("ROLLBACK TO SAVEPOINT forbidden");
      check(error.code === expected);
      return;
    }
    throw new Error("Unexpected privilege");
  };
  const tables = ["orders", "order_previews", "order_items", "order_events", "idempotency_records"];
  check(
    (
      await query(
        `SELECT c.oid FROM pg_class c WHERE relnamespace='twiggy'::regnamespace
 AND relname=ANY($1) AND relrowsecurity
 AND NOT EXISTS (SELECT FROM aclexplode(c.relacl) WHERE grantee=0)
 AND NOT has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT has_any_column_privilege('anon',oid,'SELECT,INSERT,UPDATE,REFERENCES')
 AND NOT has_any_column_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,REFERENCES')
 AND NOT has_table_privilege(oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND (relname='order_previews' OR NOT has_any_column_privilege(oid,'UPDATE'))`,
        [tables],
      )
    ).rowCount === 5,
  );
  const issue = `INSERT INTO twiggy.order_previews(id,owner,"cartId",version,digest,snapshot,total,created,expires)
 VALUES ($1,$2,$3,2,$4,'{}',272,now(),now()+interval '5 minutes')`;
  const buy = `INSERT INTO twiggy.orders(id,owner,"previewId","cartId",version,restaurant,address,subtotal,fee,total,eta,placed)
 VALUES ($1,$2,$3,$4,2,'{}','{}',272,0,272,20,now())`;
  const line = `INSERT INTO twiggy.order_items VALUES ($1,$2,1,272,272,'{}')`;
  const event = `INSERT INTO twiggy.order_events VALUES ($1,'PLACED',now())`;
  const replay = `INSERT INTO twiggy.idempotency_records VALUES ($1,'place',$2,$3,'{}',now(),now()+interval '1 day')`;
  await query(issue, [preview, a, cart, hash()]);
  await query(issue, [pending, a, cart, hash()]);
  await denied(buy, [order, a, preview, cart]);
  await query("UPDATE twiggy.order_previews SET confirmed=now(),consumed=now() WHERE id=$1", [
    preview,
  ]);
  await query(buy, [order, a, preview, cart]);
  await denied(buy, [randomUUID(), a, preview, cart], "23505");
  await query(line, [order, "D0618"]);
  await query(event, [order]);
  await query(replay, [a, hash(), hash()]);
  await denied("UPDATE twiggy.orders SET total=1 WHERE id=$1", [order]);
  await denied("UPDATE twiggy.order_previews SET total=1 WHERE id=$1", [pending]);
  const visible = async (expected) => {
    for (const table of tables)
      check(
        (await query("SELECT FROM twiggy." + table)).rowCount ===
          expected * (table === "order_previews" ? 2 : 1),
      );
  };
  await visible(1);
  await context("", "", "");
  await visible(0);
  await context(b, "", "");
  await visible(0);
  check(
    (await query("UPDATE twiggy.order_previews SET invalidated=now() WHERE id=$1", [pending]))
      .rowCount === 0,
  );
  await denied(issue, [randomUUID(), a, cart, hash()]);
  await denied(issue, [randomUUID(), b, cart, hash()]);
  await denied(buy, [randomUUID(), a, preview, cart]);
  await denied(line, [order, "D0305"]);
  await denied(event, [order]);
  await denied(replay, [a, hash(), hash()]);
  await denied("DELETE FROM twiggy.orders WHERE id=$1", [order]);
}
