import { verifyCheckout } from "./runtime-checkout.mjs";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import process from "node:process";
import console from "node:console";
import { poolOptions } from "../packages/database/dist/env.js";

function check(valid) {
  if (!valid) throw new Error("Isolation check failed");
}
async function verifyRuntime() {
  const pool = new Pool({ ...poolOptions(true), max: 1 });
  const a = randomUUID(),
    b = randomUUID(),
    subject = randomUUID(),
    hash = randomBytes(32).toString("hex");
  const client = await pool.connect();
  let released = false;
  try {
    const {
      rows: [role],
    } = await client.query(`SELECT current_user='twiggy_runtime' AND session_user=current_user
 AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
 AND NOT has_database_privilege(oid,current_database(),'CREATE')
 AND NOT has_schema_privilege(oid,'twiggy','CREATE')
 AND NOT has_schema_privilege(oid,'public','CREATE')
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
 AND NOT EXISTS(SELECT FROM pg_class WHERE relowner=r.oid)
 AND NOT has_table_privilege('twiggy.users','UPDATE,DELETE,TRUNCATE')
 AND NOT has_table_privilege('twiggy.restaurants','INSERT,UPDATE,DELETE')
 AND NOT has_table_privilege('twiggy.dishes','INSERT,UPDATE,DELETE')
 AND NOT has_column_privilege('twiggy.restaurants','description','SELECT')
 AND NOT has_any_column_privilege('twiggy.restaurants','UPDATE,INSERT')
 AND NOT has_any_column_privilege('twiggy.dishes','UPDATE,INSERT')
 AND (SELECT count(*) FROM pg_class WHERE relnamespace='twiggy'::regnamespace AND relname IN ('restaurants','dishes') AND relrowsecurity AND NOT has_any_column_privilege('anon',oid,'SELECT') AND NOT has_any_column_privilege('authenticated',oid,'SELECT'))=2
 AND NOT has_table_privilege('twiggy._prisma_migrations','SELECT')
 AND NOT has_column_privilege('twiggy.user_profiles','userId','UPDATE')
 AND NOT has_column_privilege('twiggy.evaluation_tokens','digest','UPDATE')
 AND NOT has_table_privilege('twiggy.carts','DELETE,TRUNCATE')
 AND NOT has_column_privilege('twiggy.carts','id','UPDATE')
 AND NOT has_column_privilege('twiggy.carts','user_id','UPDATE')
 AND NOT has_column_privilege('twiggy.cart_items','id','UPDATE')
 AND NOT has_column_privilege('twiggy.cart_items','cart_id','UPDATE')
 AND NOT has_column_privilege('twiggy.cart_items','dish_id','UPDATE')
 AND NOT has_table_privilege('twiggy.mcp_delegations','DELETE,TRUNCATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','id','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','userId','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','digest','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','audience','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','scope','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','createdAt','UPDATE')
 AND NOT has_column_privilege('twiggy.mcp_delegations','expiresAt','UPDATE')
 AND NOT has_column_privilege('twiggy.agent_conversations','id','UPDATE')
 AND NOT has_column_privilege('twiggy.agent_conversations','userId','UPDATE')
 AND NOT has_column_privilege('twiggy.agent_conversations','createdAt','UPDATE')
 AND NOT has_table_privilege('twiggy.agent_messages','UPDATE,DELETE,TRUNCATE')
 AND (SELECT count(*) FROM pg_class WHERE relnamespace='twiggy'::regnamespace AND relname IN ('users','addresses','user_profiles','evaluation_tokens','carts','cart_items','mcp_delegations','agent_conversations','agent_messages') AND relrowsecurity AND NOT has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE'))=9 AS safe, pg_backend_pid() AS pid
 FROM pg_roles r WHERE rolname=current_user`);
    check(role?.safe);
    const context = (owner, sub, digest) =>
      client.query(
        "SELECT set_config('twiggy.owner',$1,true),set_config('twiggy.subject',$2,true),set_config('twiggy.digest',$3,true)",
        [owner, sub, digest],
      );
    try {
      await client.query("BEGIN");
      await context(a, subject, "");
      await client.query(
        `INSERT INTO twiggy.users(id,kind,"supabaseId","updatedAt") VALUES ($1,'registered',$2,now())`,
        [a, subject],
      );
      await client.query(
        `INSERT INTO twiggy.user_profiles("userId",allergens,"updatedAt") VALUES ($1,'{}',now())`,
        [a],
      );
      await client.query(
        `INSERT INTO twiggy.addresses("userId",city,lat,lng,simulated,text,"updatedAt") VALUES ($1,'Pune',1,2,false,'Synthetic',now())`,
        [a],
      );
      await client.query(`UPDATE twiggy.user_profiles SET city='Pune' WHERE "userId"=$1`, [a]);
      check(
        (await client.query("SELECT id FROM twiggy.restaurants WHERE city='Pune'")).rowCount === 20,
      );
      check(
        (await client.query("SELECT id FROM twiggy.restaurants WHERE city<>'Pune'")).rowCount === 0,
      );
      check((await client.query("SELECT id FROM twiggy.dishes")).rowCount === 500);
      const cartA = randomUUID();
      const cartB = randomUUID();
      const itemA = randomUUID();
      const itemB = randomUUID();
      await client.query(
        `INSERT INTO twiggy.carts(id,user_id,restaurant_id,version,updated_at) VALUES ($1,$2,'R013',1,now())`,
        [cartA, a],
      );
      await client.query(
        `INSERT INTO twiggy.cart_items(id,cart_id,dish_id,quantity,updated_at) VALUES ($1,$2,'D0305',2,now())`,
        [itemA, cartA],
      );
      await context(b, "", hash);
      check((await client.query("SELECT id FROM twiggy.dishes")).rowCount === 0);
      check((await client.query("SELECT id FROM twiggy.carts")).rowCount === 0);
      check((await client.query("SELECT id FROM twiggy.cart_items")).rowCount === 0);
      await client.query(
        `INSERT INTO twiggy.users(id,kind,"expiresAt","updatedAt") VALUES ($1,'evaluation',now()+interval '1 hour',now())`,
        [b],
      );
      await client.query(
        `INSERT INTO twiggy.user_profiles("userId",allergens,"updatedAt") VALUES ($1,'{}',now())`,
        [b],
      );
      await client.query(
        `INSERT INTO twiggy.evaluation_tokens("userId",digest,"expiresAt") VALUES ($1,$2,now()+interval '1 hour')`,
        [b, hash],
      );
      check((await client.query("SELECT FROM twiggy.evaluation_tokens")).rowCount === 1);
      check((await client.query("SELECT FROM twiggy.addresses")).rowCount === 0);
      check((await client.query("SELECT FROM twiggy.carts WHERE user_id=$1", [a])).rowCount === 0);
      check(
        (await client.query("SELECT FROM twiggy.cart_items WHERE cart_id=$1", [cartA])).rowCount ===
          0,
      );
      check(
        (await client.query("UPDATE twiggy.carts SET version=99 WHERE id=$1", [cartA])).rowCount ===
          0,
      );
      check(
        (await client.query("UPDATE twiggy.cart_items SET quantity=9 WHERE id=$1", [itemA]))
          .rowCount === 0,
      );
      check(
        (await client.query("DELETE FROM twiggy.cart_items WHERE id=$1", [itemA])).rowCount === 0,
      );
      await client.query(
        `INSERT INTO twiggy.carts(id,user_id,restaurant_id,version,updated_at) VALUES ($1,$2,NULL,0,now())`,
        [cartB, b],
      );
      let crossInsertRejected = false;
      try {
        await client.query("SAVEPOINT cross_cart_item");
        await client.query(
          `INSERT INTO twiggy.cart_items(id,cart_id,dish_id,quantity,updated_at) VALUES ($1,$2,'D0305',1,now())`,
          [itemB, cartA],
        );
        await client.query("RELEASE SAVEPOINT cross_cart_item");
      } catch {
        crossInsertRejected = true;
        await client.query("ROLLBACK TO SAVEPOINT cross_cart_item");
      }
      check(crossInsertRejected);
      check(
        (
          await client.query('UPDATE twiggy.addresses SET label=$1 WHERE "userId"=$2', [
            "Forbidden",
            a,
          ])
        ).rowCount === 0,
      );
      check(
        (await client.query('UPDATE twiggy.user_profiles SET budget=111 WHERE "userId"=$1', [a]))
          .rowCount === 0,
      );
      await context(a, subject, "");
      check((await client.query("SELECT FROM twiggy.carts WHERE id=$1", [cartB])).rowCount === 0);
      check((await client.query("SELECT FROM twiggy.carts WHERE id=$1", [cartA])).rowCount === 1);
      check(
        (await client.query("SELECT FROM twiggy.cart_items WHERE id=$1", [itemA])).rowCount === 1,
      );
      check(
        (await client.query("UPDATE twiggy.cart_items SET quantity=3 WHERE id=$1", [itemA]))
          .rowCount === 1,
      );
      check(
        (await client.query("DELETE FROM twiggy.cart_items WHERE id=$1", [itemA])).rowCount === 1,
      );
      check(
        (
          await client.query("UPDATE twiggy.carts SET restaurant_id=NULL, version=2 WHERE id=$1", [
            cartA,
          ])
        ).rowCount === 1,
      );
      check((await client.query("SELECT FROM twiggy.evaluation_tokens")).rowCount === 0);
      check((await client.query("SELECT FROM twiggy.users WHERE id=$1", [b])).rowCount === 0);
      check(
        (await client.query('SELECT FROM twiggy.user_profiles WHERE "userId"=$1', [b])).rowCount ===
          0,
      );
      check(
        (await client.query('UPDATE twiggy.user_profiles SET budget=222 WHERE "userId"=$1', [b]))
          .rowCount === 0,
      );
      check(
        (await client.query('UPDATE twiggy.user_profiles SET budget=333 WHERE "userId"=$1', [a]))
          .rowCount === 1,
      );
      check(
        (
          await client.query('UPDATE twiggy.addresses SET label=$1 WHERE "userId"=$2', [
            "Allowed",
            a,
          ])
        ).rowCount === 1,
      );
      await verifyCheckout(client, context, check, a, b, cartA);

      // Phase 7A: verify mcp_delegations RLS, least-privilege grants, constraints, expiry & revocation
      const delId = randomUUID();
      const delHash = randomBytes(32).toString("hex");
      const otherDelHash = randomBytes(32).toString("hex");
      const delCtx = (owner, sub, digest, delDigest) =>
        client.query(
          "SELECT set_config('twiggy.owner',$1,true),set_config('twiggy.subject',$2,true),set_config('twiggy.digest',$3,true),set_config('twiggy.delegation_digest',$4,true)",
          [owner, sub, digest, delDigest],
        );
      const rejectSavepoint = async (label, sql, params) => {
        let failed = false;
        try {
          await client.query(`SAVEPOINT ${label}`);
          await client.query(sql, params);
          await client.query(`RELEASE SAVEPOINT ${label}`);
        } catch {
          failed = true;
          await client.query(`ROLLBACK TO SAVEPOINT ${label}`);
        }
        check(failed);
      };
      // Registered owner can issue a short-lived audience/scope-bound delegation
      await delCtx(a, subject, "", delHash);
      await client.query(
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,$3,'mcp:twiggy',ARRAY['mcp:tools']::TEXT[],now(),now()+interval '5 minutes')`,
        [delId, a, delHash],
      );
      // Bad audience, bad scope, >10m expiry, and non-hex digest must all fail CHECK constraints
      await rejectSavepoint(
        "del_bad_aud",
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,$3,'other:api',ARRAY['mcp:tools']::TEXT[],now(),now()+interval '5 minutes')`,
        [randomUUID(), a, otherDelHash],
      );
      await rejectSavepoint(
        "del_bad_scope",
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,$3,'mcp:twiggy',ARRAY['admin:all']::TEXT[],now(),now()+interval '5 minutes')`,
        [randomUUID(), a, otherDelHash],
      );
      await rejectSavepoint(
        "del_long_ttl",
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,$3,'mcp:twiggy',ARRAY['mcp:tools']::TEXT[],now(),now()+interval '15 minutes')`,
        [randomUUID(), a, otherDelHash],
      );
      await rejectSavepoint(
        "del_bad_digest",
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,'plaintext-not-sha256','mcp:twiggy',ARRAY['mcp:tools']::TEXT[],now(),now()+interval '5 minutes')`,
        [randomUUID(), a],
      );
      // Evaluation user b cannot issue a delegation or read/revoke user a's delegation
      await delCtx(b, "", hash, otherDelHash);
      await rejectSavepoint(
        "del_eval_forbidden",
        `INSERT INTO twiggy.mcp_delegations(id,"userId",digest,audience,scope,"createdAt","expiresAt") VALUES ($1,$2,$3,'mcp:twiggy',ARRAY['mcp:tools']::TEXT[],now(),now()+interval '5 minutes')`,
        [randomUUID(), b, otherDelHash],
      );
      check(
        (await client.query("SELECT FROM twiggy.mcp_delegations WHERE id=$1", [delId])).rowCount ===
          0,
      );
      check(
        (
          await client.query(`UPDATE twiggy.mcp_delegations SET "revokedAt"=now() WHERE id=$1`, [
            delId,
          ])
        ).rowCount === 0,
      );
      // Lookup by exact delegation digest without owner works; revocation succeeds once only
      await delCtx("", "", "", delHash);
      check(
        (await client.query("SELECT FROM twiggy.mcp_delegations WHERE digest=$1", [delHash]))
          .rowCount === 1,
      );
      check(
        (
          await client.query(
            `UPDATE twiggy.mcp_delegations SET "revokedAt"=now() WHERE digest=$1 AND "revokedAt" IS NULL`,
            [delHash],
          )
        ).rowCount === 1,
      );
      check(
        (
          await client.query(
            `UPDATE twiggy.mcp_delegations SET "revokedAt"=now() WHERE digest=$1 AND "revokedAt" IS NULL`,
            [delHash],
          )
        ).rowCount === 0,
      );
      await delCtx("", "", "", "");

      // Phase 7B: verify agent_conversations & agent_messages RLS, secret CHECKs, cross-user isolation & cascade delete
      const convA = randomUUID();
      const msgA = randomUUID();
      await delCtx(a, subject, "", "");
      await client.query(
        `INSERT INTO twiggy.agent_conversations(id,"userId",title,context,"updatedAt") VALUES ($1,$2,'Test Conv','{"lastRecommendations":[]}'::jsonb,now())`,
        [convA, a],
      );
      await client.query(
        `INSERT INTO twiggy.agent_messages(id,"conversationId","userId",role,content,sequence) VALUES ($1,$2,$3,'user','Hello',1)`,
        [msgA, convA, a],
      );
      // Plaintext confirmationId / live token patterns rejected by DB CHECK constraints
      await rejectSavepoint(
        "conv_conf_leak",
        `UPDATE twiggy.agent_conversations SET context='{"confirmationId":"secret"}'::jsonb WHERE id=$1`,
        [convA],
      );
      await rejectSavepoint(
        "conv_token_leak",
        `UPDATE twiggy.agent_conversations SET context='{"note":"tg_del_abc"}'::jsonb WHERE id=$1`,
        [convA],
      );
      // Cross-user isolation: b cannot read/update/delete/insert into a's conversation
      await delCtx(b, "", hash, "");
      check(
        (await client.query("SELECT FROM twiggy.agent_conversations WHERE id=$1", [convA]))
          .rowCount === 0,
      );
      check(
        (await client.query("SELECT FROM twiggy.agent_messages WHERE id=$1", [msgA])).rowCount ===
          0,
      );
      check(
        (
          await client.query(`UPDATE twiggy.agent_conversations SET title='Hijack' WHERE id=$1`, [
            convA,
          ])
        ).rowCount === 0,
      );
      check(
        (await client.query("DELETE FROM twiggy.agent_conversations WHERE id=$1", [convA]))
          .rowCount === 0,
      );
      await rejectSavepoint(
        "msg_cross_user",
        `INSERT INTO twiggy.agent_messages(id,"conversationId","userId",role,content,sequence) VALUES ($1,$2,$3,'user','Evil',2)`,
        [randomUUID(), convA, b],
      );
      // Owner deletes conversation -> cascades to agent_messages cleanly
      await delCtx(a, subject, "", "");
      check(
        (await client.query("DELETE FROM twiggy.agent_conversations WHERE id=$1", [convA]))
          .rowCount === 1,
      );
      check(
        (await client.query("SELECT FROM twiggy.agent_messages WHERE id=$1", [msgA])).rowCount ===
          0,
      );
      await delCtx("", "", "", "");
    } finally {
      await client.query("ROLLBACK");
    }
    await client.query("BEGIN READ ONLY");
    await context(a, subject, hash);
    await client.query("COMMIT");
    client.release();
    released = true;
    const {
      rows: [clean],
    } = await pool.query(`SELECT pg_backend_pid() AS pid,
 COALESCE(current_setting('twiggy.owner',true),'')='' AND COALESCE(current_setting('twiggy.subject',true),'')=''
 AND COALESCE(current_setting('twiggy.digest',true),'')='' AND COALESCE(current_setting('twiggy.delegation_digest',true),'')='' AND NOT EXISTS(SELECT FROM twiggy.users)
 AND NOT EXISTS(SELECT FROM twiggy.user_profiles) AND NOT EXISTS(SELECT FROM twiggy.evaluation_tokens)
 AND NOT EXISTS(SELECT FROM twiggy.addresses) AND NOT EXISTS(SELECT FROM twiggy.carts) AND NOT EXISTS(SELECT FROM twiggy.cart_items) AND NOT EXISTS(SELECT id FROM twiggy.restaurants) AND NOT EXISTS(SELECT id FROM twiggy.dishes) AND NOT EXISTS(SELECT FROM twiggy.orders) AND NOT EXISTS(SELECT FROM twiggy.order_previews) AND NOT EXISTS(SELECT FROM twiggy.order_items) AND NOT EXISTS(SELECT FROM twiggy.order_events) AND NOT EXISTS(SELECT FROM twiggy.idempotency_records) AND NOT EXISTS(SELECT FROM twiggy.mcp_delegations) AND NOT EXISTS(SELECT FROM twiggy.agent_conversations) AND NOT EXISTS(SELECT FROM twiggy.agent_messages) AS safe`);
    check(clean.safe && clean.pid === role.pid);
    console.log(
      "PASS: restricted login, RLS, two identity kinds, owned writes, checkout immutability, duplicate prevention and clean pooled reuse.",
    );
  } finally {
    if (!released) client.release(true);
    await pool.end();
  }
}
verifyRuntime().catch(() => {
  console.error("Runtime privilege or isolation test failed.");
  process.exitCode = 1;
});
