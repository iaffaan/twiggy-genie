BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "twiggy";
SET LOCAL search_path TO "twiggy";

-- CreateEnum
CREATE TYPE "Diet" AS ENUM ('veg', 'egg', 'nonveg');

-- CreateTable
CREATE TABLE "restaurants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "cuisine" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "open_hours" TEXT NOT NULL,
    "is_open" BOOLEAN NOT NULL,
    "price_band" INTEGER NOT NULL,

    CHECK ("lat" BETWEEN -90 AND 90),
    CHECK ("lng" BETWEEN -180 AND 180),
    CHECK ("rating" BETWEEN 0 AND 5),
    CHECK ("price_band" BETWEEN 1 AND 4),
    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dishes" (
    "id" TEXT NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "veg_type" "Diet" NOT NULL,
    "jain_friendly" BOOLEAN NOT NULL,
    "spice_level" INTEGER NOT NULL,
    "allergens" TEXT[] NOT NULL,
    "price" INTEGER NOT NULL,
    "prep_minutes" INTEGER NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,

    CHECK ("spice_level" BETWEEN 0 AND 5),
    CHECK ("price" >= 0),
    CHECK ("prep_minutes" > 0),
    CHECK ("rating" BETWEEN 0 AND 5),
    CONSTRAINT "dishes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "restaurants_city_is_open_cuisine_idx" ON "restaurants"("city", "is_open", "cuisine");

-- CreateIndex
CREATE INDEX "dishes_restaurant_id_veg_type_price_idx" ON "dishes"("restaurant_id", "veg_type", "price");

-- AddForeignKey
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "restaurants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dishes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SCHEMA "twiggy" FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE "restaurants", "dishes", "_prisma_migrations" FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TYPE "Diet" FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
