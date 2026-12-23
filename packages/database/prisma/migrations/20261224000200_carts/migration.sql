BEGIN;
SET LOCAL search_path TO twiggy;

-- CreateTable
CREATE TABLE "carts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "restaurant_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "explicit_budget" INTEGER,
    "extra_allergens" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "extra_diet" "Preference",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carts_version_check" CHECK ("version" >= 0),
    CONSTRAINT "carts_explicit_budget_check" CHECK ("explicit_budget" IS NULL OR "explicit_budget" BETWEEN 1 AND 1000000),
    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "dish_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_quantity_check" CHECK ("quantity" BETWEEN 1 AND 50),
    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carts_user_id_key" ON "carts"("user_id");

-- CreateIndex
CREATE INDEX "carts_restaurant_id_idx" ON "carts"("restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_dish_id_key" ON "cart_items"("cart_id", "dish_id");

-- CreateIndex
CREATE INDEX "cart_items_dish_id_idx" ON "cart_items"("dish_id");

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_restaurant_id_fkey"
  FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey"
  FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_dish_id_fkey"
  FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Least-privilege grants for restricted runtime role only
REVOKE ALL ON TABLE carts, cart_items
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON carts TO twiggy_runtime;
GRANT UPDATE (restaurant_id, version, explicit_budget, extra_allergens, extra_diet, updated_at)
  ON carts TO twiggy_runtime;
GRANT SELECT, INSERT, DELETE ON cart_items TO twiggy_runtime;
GRANT UPDATE (quantity, updated_at) ON cart_items TO twiggy_runtime;

-- Row Level Security enforcing per-owner isolation via transaction-local twiggy.owner
ALTER TABLE carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_cart_select ON carts FOR SELECT TO twiggy_runtime
  USING (user_id::text = current_setting('twiggy.owner', true));
CREATE POLICY own_cart_insert ON carts FOR INSERT TO twiggy_runtime
  WITH CHECK (
    user_id::text = current_setting('twiggy.owner', true)
    AND EXISTS (
      SELECT 1 FROM twiggy.users u
      WHERE u.id = user_id AND u.active
        AND (u."expiresAt" IS NULL OR u."expiresAt" > now())
    )
  );
CREATE POLICY own_cart_update ON carts FOR UPDATE TO twiggy_runtime
  USING (user_id::text = current_setting('twiggy.owner', true))
  WITH CHECK (user_id::text = current_setting('twiggy.owner', true));

CREATE POLICY own_cart_items_select ON cart_items FOR SELECT TO twiggy_runtime
  USING (EXISTS (
    SELECT 1 FROM twiggy.carts c
    WHERE c.id = cart_id AND c.user_id::text = current_setting('twiggy.owner', true)
  ));
CREATE POLICY own_cart_items_insert ON cart_items FOR INSERT TO twiggy_runtime
  WITH CHECK (EXISTS (
    SELECT 1 FROM twiggy.carts c
    WHERE c.id = cart_id AND c.user_id::text = current_setting('twiggy.owner', true)
  ));
CREATE POLICY own_cart_items_update ON cart_items FOR UPDATE TO twiggy_runtime
  USING (EXISTS (
    SELECT 1 FROM twiggy.carts c
    WHERE c.id = cart_id AND c.user_id::text = current_setting('twiggy.owner', true)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM twiggy.carts c
    WHERE c.id = cart_id AND c.user_id::text = current_setting('twiggy.owner', true)
  ));
CREATE POLICY own_cart_items_delete ON cart_items FOR DELETE TO twiggy_runtime
  USING (EXISTS (
    SELECT 1 FROM twiggy.carts c
    WHERE c.id = cart_id AND c.user_id::text = current_setting('twiggy.owner', true)
  ));

COMMIT;
