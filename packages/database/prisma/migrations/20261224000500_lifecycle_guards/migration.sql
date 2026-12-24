BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, pg_temp;

-- Store the three remaining delays at purchase. A constant default avoids rewriting old rows.
ALTER TABLE twiggy.orders
  ADD COLUMN "stageSeconds" integer[] NOT NULL DEFAULT ARRAY[15,30,30],
  ADD CONSTRAINT orders_stage_delays CHECK (
    array_ndims("stageSeconds") = 1 AND array_lower("stageSeconds",1) = 1
    AND cardinality("stageSeconds") = 3 AND array_position("stageSeconds", NULL) IS NULL
    AND 1 <= ALL("stageSeconds") AND 86400 >= ALL("stageSeconds")
  );

-- Only pre-lifecycle historical rows may be unscheduled at placement.
CREATE POLICY scheduled_purchase ON twiggy.orders AS RESTRICTIVE FOR INSERT TO twiggy_runtime
  WITH CHECK (status = 'PLACED' AND "updatedAt" = placed
    AND "acceptedAt" IS NULL AND "preparingAt" IS NULL AND "outForDeliveryAt" IS NULL
    AND "nextStatus" IS NOT NULL AND "nextStatus" = 'ACCEPTED'
    AND "nextTransitionAt" IS NOT NULL AND "nextTransitionAt" > placed
    AND "nextTransitionAt" <= placed + interval '86400 seconds');

-- Lines are written before the initial checkout event. Seal the receipt once it exists.
CREATE POLICY seal_order_lines ON twiggy.order_items AS RESTRICTIVE FOR INSERT TO twiggy_runtime
  WITH CHECK (NOT EXISTS (SELECT FROM twiggy.order_events e WHERE e."orderId" = order_items."orderId"));

ALTER POLICY insert_initial_event ON twiggy.order_events WITH CHECK (
  status = 'PLACED' AND "previousStatus" IS NULL AND sequence = 1 AND source = 'checkout'
  AND reason IS NULL AND EXISTS (
    SELECT FROM twiggy.orders o WHERE o.id = order_events."orderId"
      AND o.owner::text = current_setting('twiggy.owner',true)
      AND o.status = 'PLACED' AND o.placed = order_events.created
  )
);

ALTER POLICY insert_cancel_event ON twiggy.order_events WITH CHECK (
  status = 'CANCELLED' AND source = 'user' AND "previousStatus" IS NOT NULL
  AND EXISTS (
    SELECT FROM twiggy.orders o WHERE o.id = order_events."orderId"
      AND o.owner::text = current_setting('twiggy.owner',true)
      AND o.status = 'CANCELLED' AND o."cancelledAt" = order_events.created
      AND o."updatedAt" = order_events.created
      AND o."cancellationReason" IS NOT DISTINCT FROM order_events.reason
      AND ((o."acceptedAt" IS NULL AND order_events."previousStatus" = 'PLACED' AND order_events.sequence = 2)
        OR (o."acceptedAt" IS NOT NULL AND order_events."previousStatus" = 'ACCEPTED' AND order_events.sequence = 3))
  )
);

-- A deferred check sees the event written later in the same transaction. A definer
-- is needed for ownerless worker commits after the worker function has returned.
CREATE FUNCTION twiggy.require_transition_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  prior twiggy."OrderStatus";
BEGIN
  IF TG_OP = 'UPDATE' THEN
    prior := OLD.status;
    IF NEW."stageSeconds" IS DISTINCT FROM OLD."stageSeconds" OR NEW.status = OLD.status THEN
      RAISE EXCEPTION 'Invalid lifecycle edit' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NOT EXISTS (
    SELECT FROM twiggy.order_events e
    WHERE e."orderId" = NEW.id AND e.status = NEW.status
      AND e."previousStatus" IS NOT DISTINCT FROM prior AND e.created = NEW."updatedAt"
      AND e.reason IS NOT DISTINCT FROM NEW."cancellationReason"
  ) THEN
    RAISE EXCEPTION 'Matching lifecycle event required' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION twiggy.require_transition_event() FROM PUBLIC, anon, authenticated, service_role, twiggy_runtime;
CREATE CONSTRAINT TRIGGER order_transition_has_event AFTER INSERT OR UPDATE ON twiggy.orders
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION twiggy.require_transition_event();

-- Keep the original signature for already-running servers. Caller time and
-- intervals are validated for compatibility but never determine eligibility or cadence.
CREATE OR REPLACE FUNCTION twiggy.advance_due_orders(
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
SET search_path = pg_catalog, pg_temp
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
    SELECT o.id, o.status, o."nextStatus", o."nextTransitionAt", o."updatedAt", o."stageSeconds"
    FROM twiggy.orders o
    WHERE o."nextTransitionAt" IS NOT NULL
      AND o."nextTransitionAt" <= statement_timestamp()
      AND (NULLIF(current_setting('twiggy.owner', true), '') IS NULL
           OR o.owner::text = current_setting('twiggy.owner', true))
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
      v_future_at := v_event_at + make_interval(secs => v_row."stageSeconds"[1]);
    ELSIF v_row.status = 'ACCEPTED' AND v_row."nextStatus" = 'PREPARING' THEN
      v_next := 'PREPARING';
      v_seq := 3;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := 'OUT_FOR_DELIVERY';
      v_future_at := v_event_at + make_interval(secs => v_row."stageSeconds"[2]);
    ELSIF v_row.status = 'PREPARING' AND v_row."nextStatus" = 'OUT_FOR_DELIVERY' THEN
      v_next := 'OUT_FOR_DELIVERY';
      v_seq := 4;
      v_event_at := GREATEST(v_row."nextTransitionAt", v_row."updatedAt");
      v_future_status := 'DELIVERED';
      v_future_at := v_event_at + make_interval(secs => v_row."stageSeconds"[3]);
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


REVOKE ALL ON FUNCTION twiggy.advance_due_orders(integer,timestamptz,integer,integer,integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION twiggy.advance_due_orders(integer,timestamptz,integer,integer,integer)
  TO twiggy_runtime;
COMMIT;
