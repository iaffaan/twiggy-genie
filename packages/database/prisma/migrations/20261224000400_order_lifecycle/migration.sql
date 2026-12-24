BEGIN;
SET LOCAL search_path TO twiggy;

-- CreateEnum
CREATE TYPE "OrderTransitionSource" AS ENUM ('checkout', 'simulator', 'user');

-- Additive lifecycle columns on orders (preserve all existing Phase 5B rows and snapshots).
ALTER TABLE "orders"
  ADD COLUMN "updatedAt" TIMESTAMPTZ(3),
  ADD COLUMN "acceptedAt" TIMESTAMPTZ(3),
  ADD COLUMN "preparingAt" TIMESTAMPTZ(3),
  ADD COLUMN "outForDeliveryAt" TIMESTAMPTZ(3),
  ADD COLUMN "deliveredAt" TIMESTAMPTZ(3),
  ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
  ADD COLUMN "cancellationReason" TEXT,
  ADD COLUMN "nextStatus" "OrderStatus",
  ADD COLUMN "nextTransitionAt" TIMESTAMPTZ(3),
  ADD COLUMN "simulationAccelerated" BOOLEAN NOT NULL DEFAULT true;

-- Backfill updatedAt from original placed timestamp; leave legacy pre-5C orders unscheduled (NULL)
-- so existing historical orders are never unexpectedly mutated on first simulator boot.
UPDATE "orders" SET "updatedAt" = "placed" WHERE "updatedAt" IS NULL;
ALTER TABLE "orders"
  ALTER COLUMN "updatedAt" SET NOT NULL,
  ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_cancellation_reason_check"
    CHECK ("cancellationReason" IS NULL OR char_length("cancellationReason") BETWEEN 1 AND 300),
  ADD CONSTRAINT "orders_schedule_check"
    CHECK (
      (("nextStatus" IS NULL) = ("nextTransitionAt" IS NULL))
      AND (
        (status IN ('DELIVERED', 'CANCELLED') AND "nextStatus" IS NULL AND "nextTransitionAt" IS NULL)
        OR (status = 'PLACED' AND ("nextStatus" IS NULL OR "nextStatus" = 'ACCEPTED'))
        OR (status = 'ACCEPTED' AND ("nextStatus" IS NULL OR "nextStatus" = 'PREPARING'))
        OR (status = 'PREPARING' AND ("nextStatus" IS NULL OR "nextStatus" = 'OUT_FOR_DELIVERY'))
        OR (status = 'OUT_FOR_DELIVERY' AND ("nextStatus" IS NULL OR "nextStatus" = 'DELIVERED'))
      )
    ),
  ADD CONSTRAINT "orders_lifecycle_timestamps_check"
    CHECK (
      "updatedAt" >= placed
      AND (status <> 'CANCELLED' OR ("cancelledAt" IS NOT NULL AND "deliveredAt" IS NULL))
      AND (status <> 'DELIVERED' OR ("deliveredAt" IS NOT NULL AND "cancelledAt" IS NULL))
      AND (status = 'CANCELLED' OR ("cancelledAt" IS NULL AND "cancellationReason" IS NULL))
      AND (status = 'DELIVERED' OR "deliveredAt" IS NULL)
    );

-- Bounded polling index for pending simulator transitions + deterministic owner history index.
CREATE INDEX "orders_pending_transition_idx"
  ON "orders" ("nextTransitionAt", "id")
  WHERE "nextTransitionAt" IS NOT NULL
    AND status NOT IN ('DELIVERED', 'CANCELLED');

CREATE INDEX "orders_owner_placed_id_idx"
  ON "orders" ("owner", "placed" DESC, "id" DESC);

-- Additive lifecycle event metadata on order_events (existing PK (orderId, status) preserved).
ALTER TABLE "order_events"
  ADD COLUMN "eventId" UUID,
  ADD COLUMN "sequence" INTEGER,
  ADD COLUMN "previousStatus" "OrderStatus",
  ADD COLUMN "source" "OrderTransitionSource",
  ADD COLUMN "reason" TEXT;

-- Backfill existing Phase 5B PLACED events.
UPDATE "order_events"
SET
  "eventId" = gen_random_uuid(),
  "sequence" = 1,
  "previousStatus" = NULL,
  "source" = 'checkout'
WHERE "eventId" IS NULL;

ALTER TABLE "order_events"
  ALTER COLUMN "eventId" SET NOT NULL,
  ALTER COLUMN "eventId" SET DEFAULT gen_random_uuid(),
  ALTER COLUMN "sequence" SET NOT NULL,
  ALTER COLUMN "sequence" SET DEFAULT 1,
  ALTER COLUMN "source" SET NOT NULL,
  ALTER COLUMN "source" SET DEFAULT 'checkout';

CREATE UNIQUE INDEX "order_events_eventId_key" ON "order_events"("eventId");
CREATE UNIQUE INDEX "order_events_orderId_sequence_key" ON "order_events"("orderId", "sequence");

ALTER TABLE "order_events"
  ADD CONSTRAINT "order_events_reason_check"
    CHECK ("reason" IS NULL OR char_length("reason") BETWEEN 1 AND 300),
  ADD CONSTRAINT "order_events_transition_check"
    CHECK (
      (status = 'PLACED' AND "previousStatus" IS NULL AND sequence = 1 AND source = 'checkout' AND reason IS NULL)
      OR (status = 'ACCEPTED' AND "previousStatus" = 'PLACED' AND sequence = 2 AND source = 'simulator' AND reason IS NULL)
      OR (status = 'PREPARING' AND "previousStatus" = 'ACCEPTED' AND sequence = 3 AND source = 'simulator' AND reason IS NULL)
      OR (status = 'OUT_FOR_DELIVERY' AND "previousStatus" = 'PREPARING' AND sequence = 4 AND source = 'simulator' AND reason IS NULL)
      OR (status = 'DELIVERED' AND "previousStatus" = 'OUT_FOR_DELIVERY' AND sequence = 5 AND source = 'simulator' AND reason IS NULL)
      OR (status = 'CANCELLED' AND "previousStatus" IN ('PLACED', 'ACCEPTED') AND sequence IN (2, 3) AND source = 'user')
    );

-- Defense-in-depth trigger preventing immutable snapshot edits and illegal status transitions.
CREATE FUNCTION twiggy.enforce_order_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, twiggy
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.owner IS DISTINCT FROM OLD.owner
    OR NEW."previewId" IS DISTINCT FROM OLD."previewId"
    OR NEW."cartId" IS DISTINCT FROM OLD."cartId"
    OR NEW.version IS DISTINCT FROM OLD.version
    OR NEW.restaurant IS DISTINCT FROM OLD.restaurant
    OR NEW.address IS DISTINCT FROM OLD.address
    OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
    OR NEW.fee IS DISTINCT FROM OLD.fee
    OR NEW.total IS DISTINCT FROM OLD.total
    OR NEW.eta IS DISTINCT FROM OLD.eta
    OR NEW.placed IS DISTINCT FROM OLD.placed
    OR NEW."simulationAccelerated" IS DISTINCT FROM OLD."simulationAccelerated" THEN
    RAISE EXCEPTION 'Immutable order fields cannot be modified' USING ERRCODE = '22023';
  END IF;

  IF OLD.status IN ('DELIVERED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Terminal order cannot be modified' USING ERRCODE = '22023';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'PLACED' AND NEW.status IN ('ACCEPTED', 'CANCELLED'))
      OR (OLD.status = 'ACCEPTED' AND NEW.status IN ('PREPARING', 'CANCELLED'))
      OR (OLD.status = 'PREPARING' AND NEW.status = 'OUT_FOR_DELIVERY')
      OR (OLD.status = 'OUT_FOR_DELIVERY' AND NEW.status = 'DELIVERED')
    ) THEN
      RAISE EXCEPTION 'Invalid order status transition from % to %', OLD.status, NEW.status
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW."updatedAt" < OLD."updatedAt" THEN
    RAISE EXCEPTION 'Order updatedAt cannot move backward' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER orders_enforce_update
  BEFORE UPDATE ON "orders"
  FOR EACH ROW
  EXECUTE FUNCTION twiggy.enforce_order_update();

-- Narrowly scoped SECURITY DEFINER worker advancing due orders by exactly one legal stage per call.
-- Returns zero PII, zero owner IDs, zero addresses, zero prices and zero credentials.
-- Uses FOR UPDATE SKIP LOCKED for multi-worker safety and avoids lock cycles with user cancellation.
CREATE FUNCTION twiggy.advance_due_orders(
  p_limit integer,
  p_now timestamptz,
  p_accepted_to_preparing_sec integer,
  p_preparing_to_out_sec integer,
  p_out_to_delivered_sec integer
)
RETURNS TABLE (
  order_id uuid,
  previous_status twiggy."OrderStatus",
  new_status twiggy."OrderStatus",
  transition_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, twiggy
AS $$
DECLARE
  v_row RECORD;
  v_next twiggy."OrderStatus";
  v_seq integer;
  v_event_at timestamptz(3);
  v_future_status twiggy."OrderStatus";
  v_future_at timestamptz(3);
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50 THEN
    RAISE EXCEPTION 'p_limit must be between 1 and 50' USING ERRCODE = '22023';
  END IF;
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'p_now is required' USING ERRCODE = '22023';
  END IF;
  IF p_accepted_to_preparing_sec IS NULL OR p_accepted_to_preparing_sec < 1 OR p_accepted_to_preparing_sec > 86400
    OR p_preparing_to_out_sec IS NULL OR p_preparing_to_out_sec < 1 OR p_preparing_to_out_sec > 86400
    OR p_out_to_delivered_sec IS NULL OR p_out_to_delivered_sec < 1 OR p_out_to_delivered_sec > 86400 THEN
    RAISE EXCEPTION 'Stage intervals must be between 1 and 86400 seconds' USING ERRCODE = '22023';
  END IF;

  FOR v_row IN
    SELECT o.id, o.status, o."nextStatus", o."nextTransitionAt", o."updatedAt"
    FROM twiggy.orders o
    WHERE o."nextTransitionAt" IS NOT NULL
      AND o."nextTransitionAt" <= p_now
      AND o.status NOT IN ('DELIVERED', 'CANCELLED')
    ORDER BY o."nextTransitionAt" ASC, o.id ASC
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_row.status = 'PLACED' AND v_row."nextStatus" = 'ACCEPTED' THEN
      v_next := 'ACCEPTED';
      v_seq := 2;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := 'PREPARING';
      v_future_at := v_event_at + make_interval(secs => p_accepted_to_preparing_sec);
    ELSIF v_row.status = 'ACCEPTED' AND v_row."nextStatus" = 'PREPARING' THEN
      v_next := 'PREPARING';
      v_seq := 3;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := 'OUT_FOR_DELIVERY';
      v_future_at := v_event_at + make_interval(secs => p_preparing_to_out_sec);
    ELSIF v_row.status = 'PREPARING' AND v_row."nextStatus" = 'OUT_FOR_DELIVERY' THEN
      v_next := 'OUT_FOR_DELIVERY';
      v_seq := 4;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := 'DELIVERED';
      v_future_at := v_event_at + make_interval(secs => p_out_to_delivered_sec);
    ELSIF v_row.status = 'OUT_FOR_DELIVERY' AND v_row."nextStatus" = 'DELIVERED' THEN
      v_next := 'DELIVERED';
      v_seq := 5;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := NULL;
      v_future_at := NULL;
    ELSE
      CONTINUE;
    END IF;

    UPDATE twiggy.orders
    SET
      status = v_next,
      "updatedAt" = v_event_at,
      "acceptedAt" = CASE WHEN v_next = 'ACCEPTED' THEN v_event_at ELSE "acceptedAt" END,
      "preparingAt" = CASE WHEN v_next = 'PREPARING' THEN v_event_at ELSE "preparingAt" END,
      "outForDeliveryAt" = CASE WHEN v_next = 'OUT_FOR_DELIVERY' THEN v_event_at ELSE "outForDeliveryAt" END,
      "deliveredAt" = CASE WHEN v_next = 'DELIVERED' THEN v_event_at ELSE "deliveredAt" END,
      "nextStatus" = v_future_status,
      "nextTransitionAt" = v_future_at
    WHERE id = v_row.id;

    INSERT INTO twiggy.order_events ("orderId", status, created, "eventId", sequence, "previousStatus", source, reason)
    VALUES (v_row.id, v_next, v_event_at, gen_random_uuid(), v_seq, v_row.status, 'simulator', NULL);

    order_id := v_row.id;
    previous_status := v_row.status;
    new_status := v_next;
    transition_at := v_event_at;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- Least-privilege grants for new enum, cancellation columns and worker function.
REVOKE ALL ON TYPE "OrderTransitionSource" FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON TYPE "OrderTransitionSource" TO twiggy_runtime;

REVOKE ALL ON FUNCTION twiggy.enforce_order_update() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION twiggy.advance_due_orders(integer, timestamptz, integer, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION twiggy.advance_due_orders(integer, timestamptz, integer, integer, integer)
  TO twiggy_runtime;

GRANT UPDATE (status, "updatedAt", "cancelledAt", "cancellationReason", "nextStatus", "nextTransitionAt")
  ON "orders" TO twiggy_runtime;

-- Allow owner-scoped cancellation strictly from PLACED or ACCEPTED.
CREATE POLICY cancel_own_order ON "orders" FOR UPDATE TO twiggy_runtime
  USING (
    owner::text = current_setting('twiggy.owner', true)
    AND status IN ('PLACED', 'ACCEPTED')
  )
  WITH CHECK (
    owner::text = current_setting('twiggy.owner', true)
    AND status = 'CANCELLED'
    AND "nextStatus" IS NULL
    AND "nextTransitionAt" IS NULL
    AND "cancelledAt" IS NOT NULL
  );

-- Tighten order_events policies: SELECT own, INSERT initial PLACED (checkout) or CANCELLED (user).
DROP POLICY own_events ON "order_events";

CREATE POLICY read_own_events ON "order_events" FOR SELECT TO twiggy_runtime
  USING (EXISTS (
    SELECT 1 FROM twiggy.orders o
    WHERE o.id = "orderId" AND o.owner::text = current_setting('twiggy.owner', true)
  ));

CREATE POLICY insert_initial_event ON "order_events" FOR INSERT TO twiggy_runtime
  WITH CHECK (
    status = 'PLACED'
    AND "previousStatus" IS NULL
    AND sequence = 1
    AND source = 'checkout'
    AND reason IS NULL
    AND EXISTS (
      SELECT 1 FROM twiggy.orders o
      WHERE o.id = "orderId" AND o.owner::text = current_setting('twiggy.owner', true)
    )
  );

CREATE POLICY insert_cancel_event ON "order_events" FOR INSERT TO twiggy_runtime
  WITH CHECK (
    status = 'CANCELLED'
    AND "previousStatus" IN ('PLACED', 'ACCEPTED')
    AND sequence IN (2, 3)
    AND source = 'user'
    AND EXISTS (
      SELECT 1 FROM twiggy.orders o
      WHERE o.id = "orderId" AND o.owner::text = current_setting('twiggy.owner', true)
    )
  );

COMMIT;
