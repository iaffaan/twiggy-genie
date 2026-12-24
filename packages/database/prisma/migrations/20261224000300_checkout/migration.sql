BEGIN;
SET LOCAL search_path TO twiggy;
-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "order_previews" (
    "id" UUID NOT NULL,
    "owner" UUID NOT NULL,
    "cartId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "digest" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "created" TIMESTAMPTZ(3) NOT NULL,
    "expires" TIMESTAMPTZ(3) NOT NULL,
    "confirmed" TIMESTAMPTZ(3),
    "challenge" TEXT,
    "approved" TIMESTAMPTZ(3),
    "consumed" TIMESTAMPTZ(3),
    "invalidated" TIMESTAMPTZ(3),

    CONSTRAINT "order_previews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "owner" UUID NOT NULL,
    "previewId" UUID NOT NULL,
    "cartId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "restaurant" JSONB NOT NULL,
    "address" JSONB NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "fee" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "eta" INTEGER NOT NULL,
    "placed" TIMESTAMPTZ(3) NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PLACED',

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "orderId" UUID NOT NULL,
    "dishId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("orderId","dishId")
);

-- CreateTable
CREATE TABLE "order_events" (
    "orderId" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PLACED',
    "created" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("orderId","status")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "owner" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "created" TIMESTAMPTZ(3) NOT NULL,
    "expires" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("owner","operation","keyHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_previews_digest_key" ON "order_previews"("digest");

-- CreateIndex
CREATE INDEX "order_previews_owner_consumed_invalidated_idx" ON "order_previews"("owner", "consumed", "invalidated");

-- CreateIndex
CREATE UNIQUE INDEX "order_previews_id_owner_cartId_version_total_key" ON "order_previews"("id", "owner", "cartId", "version", "total");

-- CreateIndex
CREATE UNIQUE INDEX "orders_previewId_key" ON "orders"("previewId");

-- CreateIndex
CREATE INDEX "orders_owner_placed_idx" ON "orders"("owner", "placed");

-- CreateIndex
CREATE UNIQUE INDEX "orders_cartId_version_key" ON "orders"("cartId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "orders_previewId_owner_cartId_version_total_key" ON "orders"("previewId", "owner", "cartId", "version", "total");

-- CreateIndex
CREATE INDEX "idempotency_records_expires_idx" ON "idempotency_records"("expires");

-- AddForeignKey
ALTER TABLE "order_previews" ADD CONSTRAINT "order_previews_owner_fkey" FOREIGN KEY ("owner") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "order_previews" ADD CONSTRAINT "order_previews_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "carts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_previewId_owner_cartId_version_total_fkey" FOREIGN KEY ("previewId", "owner", "cartId", "version", "total") REFERENCES "order_previews"("id", "owner", "cartId", "version", "total") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_owner_fkey" FOREIGN KEY ("owner") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE order_previews
 ADD CHECK (version >= 0 AND total >= 0 AND expires > created AND digest ~ '^[a-f0-9]{64}$'),
 ADD CHECK (approved IS NULL OR (total > 2000 AND confirmed IS NOT NULL AND challenge IS NOT NULL AND approved >= confirmed AND approved < expires)),
 ADD CHECK (consumed IS NULL OR (invalidated IS NULL AND confirmed IS NOT NULL AND consumed >= confirmed AND consumed < expires AND (total <= 2000 OR (approved IS NOT NULL AND consumed >= approved))));
ALTER TABLE orders ADD CHECK (subtotal >= 0 AND fee >= 0 AND eta >= 0 AND total = subtotal + fee);
ALTER TABLE order_items ADD CHECK (quantity BETWEEN 1 AND 50 AND "unitPrice" >= 0 AND subtotal = quantity * "unitPrice");
ALTER TABLE idempotency_records ADD CHECK (expires > created AND "keyHash" ~ '^[a-f0-9]{64}$' AND fingerprint ~ '^[a-f0-9]{64}$');

REVOKE ALL ON TYPE "OrderStatus" FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON TYPE "OrderStatus" TO twiggy_runtime;
REVOKE ALL ON order_previews, orders, order_items, order_events, idempotency_records FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON order_previews, orders, order_items, order_events, idempotency_records TO twiggy_runtime;
GRANT UPDATE (confirmed, challenge, approved, consumed, invalidated) ON order_previews TO twiggy_runtime;

ALTER TABLE order_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY preview_read ON order_previews FOR SELECT TO twiggy_runtime
 USING (owner::text = current_setting('twiggy.owner',true));
CREATE POLICY preview_issue ON order_previews FOR INSERT TO twiggy_runtime
 WITH CHECK (owner::text = current_setting('twiggy.owner',true)
 AND confirmed IS NULL AND approved IS NULL AND consumed IS NULL AND invalidated IS NULL AND challenge IS NULL
 AND EXISTS (SELECT FROM twiggy.carts c WHERE c.id="cartId" AND c.user_id=owner AND c.version=order_previews.version));
CREATE POLICY preview_transition ON order_previews FOR UPDATE TO twiggy_runtime
 USING (owner::text = current_setting('twiggy.owner',true) AND consumed IS NULL AND invalidated IS NULL)
 WITH CHECK (owner::text = current_setting('twiggy.owner',true) AND (invalidated IS NOT NULL OR expires > clock_timestamp()));

CREATE POLICY receipt_read ON orders FOR SELECT TO twiggy_runtime
 USING (owner::text = current_setting('twiggy.owner',true));
CREATE POLICY receipt_insert ON orders FOR INSERT TO twiggy_runtime
 WITH CHECK (owner::text = current_setting('twiggy.owner',true) AND status='PLACED'
 AND EXISTS (SELECT FROM twiggy.order_previews p WHERE p.id="previewId" AND p.consumed=orders.placed AND p.invalidated IS NULL));
CREATE POLICY own_lines ON order_items TO twiggy_runtime
 USING (EXISTS (SELECT FROM twiggy.orders o WHERE o.id="orderId" AND o.owner::text=current_setting('twiggy.owner',true)));
CREATE POLICY own_events ON order_events TO twiggy_runtime
 USING (EXISTS (SELECT FROM twiggy.orders o WHERE o.id="orderId" AND o.owner::text=current_setting('twiggy.owner',true)))
 WITH CHECK (status='PLACED' AND EXISTS (SELECT FROM twiggy.orders o WHERE o.id="orderId" AND o.owner::text=current_setting('twiggy.owner',true)));
CREATE POLICY own_replay ON idempotency_records TO twiggy_runtime
 USING (owner::text=current_setting('twiggy.owner',true));
COMMIT;
