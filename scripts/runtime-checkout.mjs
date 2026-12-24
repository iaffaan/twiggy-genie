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
 AND (relname IN ('order_previews','orders') OR NOT has_any_column_privilege(oid,'UPDATE'))`,
        [tables],
      )
    ).rowCount === 5,
  );
  // Verify orders only grants UPDATE on the 6 cancellation columns — all immutable snapshot fields remain locked.
  check(
    (
      await query(
        `SELECT NOT has_column_privilege('twiggy.orders',col,'UPDATE') AS locked
         FROM unnest(ARRAY['id','owner','previewId','cartId','version','restaurant','address','subtotal','fee','total','eta','placed','simulationAccelerated','stageSeconds','acceptedAt','preparingAt','outForDeliveryAt','deliveredAt']) AS col`,
      )
    ).rows.every((r) => r.locked),
  );
  // Verify SECURITY DEFINER worker function permissions and hardened search_path.
  const {
    rows: [fn],
  } = await query(
    `SELECT p.prosecdef,
      p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp'] AS safe_path,
      NOT has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
      AND NOT EXISTS (SELECT FROM aclexplode(p.proacl) WHERE grantee=0)
      AND has_function_privilege('twiggy_runtime', p.oid, 'EXECUTE') AS safe_grants
     FROM pg_proc p
     WHERE p.pronamespace = 'twiggy'::regnamespace AND p.proname = 'advance_due_orders'`,
  );
  check(Boolean(fn?.prosecdef && fn.safe_path && fn.safe_grants));
  check(
    (
      await query(`SELECT FROM pg_proc p WHERE pronamespace='twiggy'::regnamespace
   AND proname='require_transition_event' AND prosecdef AND proconfig @> ARRAY['search_path=pg_catalog, pg_temp']
   AND NOT has_function_privilege('twiggy_runtime',oid,'EXECUTE')
   AND NOT has_function_privilege('anon',oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',oid,'EXECUTE')
   AND NOT has_function_privilege('service_role',oid,'EXECUTE')`)
    ).rowCount === 1,
  );
  const issue = `INSERT INTO twiggy.order_previews(id,owner,"cartId",version,digest,snapshot,total,created,expires)
 VALUES ($1,$2,$3,2,$4,'{}',272,now()-interval '3 minutes',now()+interval '5 minutes')`;
  const buy = `INSERT INTO twiggy.orders(id,owner,"previewId","cartId",version,restaurant,address,subtotal,fee,total,eta,placed,"updatedAt","nextStatus","nextTransitionAt","simulationAccelerated")
 VALUES ($1,$2,$3,$4,2,'{}','{}',272,0,272,20,$5::timestamptz,$5::timestamptz,'ACCEPTED',$5::timestamptz + interval '15 seconds',true)`;
  const line = `INSERT INTO twiggy.order_items VALUES ($1,$2,1,272,272,'{}')`;
  const event = `INSERT INTO twiggy.order_events("orderId",status,created,"eventId",sequence,"previousStatus",source,reason) VALUES ($1,'PLACED',$2,gen_random_uuid(),1,NULL,'checkout',NULL)`;
  const replay = `INSERT INTO twiggy.idempotency_records VALUES ($1,'place',$2,$3,'{}',now(),now()+interval '1 day')`;
  const basePlaced = new Date("2026-12-24T00:00:00.000Z");
  await query(issue, [preview, a, cart, hash()]);
  await query(issue, [pending, a, cart, hash()]);
  await denied(buy, [order, a, preview, cart, basePlaced]);
  await query(
    "UPDATE twiggy.order_previews SET confirmed=now()-interval '2 minutes',consumed=now()-interval '2 minutes' WHERE id=$1",
    [preview],
  );
  // The owner is a fresh rollback-only fixture. Never set the worker clock to advance unrelated orders.
  const {
    rows: [{ consumed }],
  } = await query("SELECT consumed FROM twiggy.order_previews WHERE id=$1", [preview]);
  await query("SAVEPOINT future_fixture");
  await query(buy.replace("15 seconds", "1 hour"), [order, a, preview, cart, consumed]);
  await query(event, [order, consumed]);
  const premature = await query(
    "SELECT * FROM twiggy.advance_due_orders(10,statement_timestamp()+interval '1 year',1,1,1)",
  );
  check(premature.rowCount === 0);
  await query("ROLLBACK TO SAVEPOINT future_fixture");
  await query(buy, [order, a, preview, cart, consumed]);
  const {
    rows: [placedRow],
  } = await query(`SELECT placed FROM twiggy.orders WHERE id=$1`, [order]);
  await denied(buy, [randomUUID(), a, preview, cart, placedRow.placed], "23505");
  await query(line, [order, "D0618"]);
  await query(event, [order, placedRow.placed]);
  await query(replay, [a, hash(), hash()]);
  await denied("UPDATE twiggy.orders SET total=1 WHERE id=$1", [order]);
  await denied("UPDATE twiggy.orders SET status='DELIVERED' WHERE id=$1", [order], "22023");
  await denied("UPDATE twiggy.order_previews SET total=1 WHERE id=$1", [pending]);
  // Verify runtime cannot directly insert simulator lifecycle events.
  await denied(
    `INSERT INTO twiggy.order_events("orderId",status,created,"eventId",sequence,"previousStatus",source,reason) VALUES ($1,'ACCEPTED',now(),gen_random_uuid(),2,'PLACED','simulator',NULL)`,
    [order],
  );
  await denied(line, [order, "D0305"]);
  const cancellation = `INSERT INTO twiggy.order_events("orderId",status,created,sequence,"previousStatus",source,reason)
    VALUES ($1,'CANCELLED',$2,$3,$4,'user',$5)`;
  const cancel = `UPDATE twiggy.orders SET status='CANCELLED',"updatedAt"=now(),"cancelledAt"=now(),
    "nextStatus"=NULL,"nextTransitionAt"=NULL WHERE id=$1`;
  await denied(cancellation, [order, consumed, 2, "PLACED", null]);
  async function verifyCancel(previous, sequence) {
    await query("SAVEPOINT cancel_probe");
    check((await query(cancel, [order])).rowCount === 1);
    const {
      rows: [{ cancelledAt }],
    } = await query('SELECT "cancelledAt" FROM twiggy.orders WHERE id=$1', [order]);
    await denied("SET CONSTRAINTS ALL IMMEDIATE", [], "23514");
    await denied(cancellation, [order, cancelledAt, sequence, previous, "mismatched"]);
    await denied(cancellation, [order, cancelledAt, sequence === 2 ? 3 : 2, previous, null]);
    await denied(cancellation, [order, consumed, sequence, previous, null]);
    await query(cancellation, [order, cancelledAt, sequence, previous, null]);
    await query("SET CONSTRAINTS ALL IMMEDIATE");
    await query("ROLLBACK TO SAVEPOINT cancel_probe");
  }
  await verifyCancel("PLACED", 2);
  // Even a past caller time and 1-second parameters cannot override the due row's stored cadence.
  const step = () =>
    query(
      "SELECT * FROM twiggy.advance_due_orders(10,statement_timestamp()-interval '1 day',1,1,1)",
    );
  const step1 = await step();
  const matched1 = step1.rows[0];
  check(
    step1.rowCount === 1 &&
      matched1.order_id === order &&
      matched1.previous_status === "PLACED" &&
      matched1.new_status === "ACCEPTED",
  );
  check(
    Object.keys(matched1).sort().join(",") === "new_status,order_id,previous_status,transition_at",
  );
  check(matched1.transition_at.getTime() === consumed.getTime() + 15000);
  await verifyCancel("ACCEPTED", 3);
  const step2 = await step();
  check(
    step2.rowCount === 1 &&
      step2.rows[0].new_status === "PREPARING" &&
      step2.rows[0].transition_at.getTime() === consumed.getTime() + 30000,
  );
  check((await query(cancel, [order])).rowCount === 0);
  await query("SET CONSTRAINTS ALL IMMEDIATE");
  await query("SET CONSTRAINTS ALL DEFERRED");
  const visible = async (expected) => {
    for (const table of tables)
      check(
        (await query("SELECT FROM twiggy." + table)).rowCount ===
          expected * (table === "order_previews" ? 2 : table === "order_events" ? 3 : 1),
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
  await denied(buy, [randomUUID(), a, preview, cart, basePlaced]);
  await denied(line, [order, "D0305"]);
  await denied(event, [order, basePlaced]);
  await denied(replay, [a, hash(), hash()]);
  await denied("DELETE FROM twiggy.orders WHERE id=$1", [order]);
}
