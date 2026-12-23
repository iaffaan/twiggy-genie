BEGIN;
SET LOCAL search_path TO twiggy;
-- CreateEnum
CREATE TYPE "IdentityKind" AS ENUM ('registered', 'evaluation');

-- CreateEnum
CREATE TYPE "Preference" AS ENUM ('veg', 'jain', 'eggetarian', 'nonveg');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "supabaseId" UUID,
    "kind" "IdentityKind" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CHECK ((kind='registered' AND "supabaseId" IS NOT NULL AND "expiresAt" IS NULL)
      OR (kind='evaluation' AND "supabaseId" IS NULL AND "expiresAt" IS NOT NULL)),
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "userId" UUID NOT NULL,
    "displayName" TEXT,
    "city" TEXT,
    "diet" "Preference",
    "allergens" TEXT[] NOT NULL,
    "budget" INTEGER,
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CHECK (budget BETWEEN 1 AND 1000000),
    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "addresses" (
    "userId" UUID NOT NULL,
    "label" TEXT,
    "text" TEXT,
    "city" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "simulated" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180),
    CHECK ((simulated AND text IS NULL) OR (NOT simulated AND text IS NOT NULL)),
    CONSTRAINT "addresses_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "evaluation_tokens" (
    "userId" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "evaluation_tokens_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_supabaseId_key" ON "users"("supabaseId");

-- CreateIndex
CREATE INDEX "users_expiresAt_idx" ON "users"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_tokens_digest_key" ON "evaluation_tokens"("digest");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "evaluation_tokens" ADD CONSTRAINT "evaluation_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- No password or login until separate provisioning.
CREATE ROLE twiggy_runtime NOLOGIN NOINHERIT;
REVOKE ALL ON TABLE users, user_profiles, addresses, evaluation_tokens
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TYPE "IdentityKind", "Preference" FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA twiggy TO twiggy_runtime;
GRANT USAGE ON TYPE "IdentityKind", "Preference" TO twiggy_runtime;
GRANT SELECT, INSERT ON users, user_profiles, addresses, evaluation_tokens TO twiggy_runtime;
GRANT UPDATE ("displayName", city, diet, allergens, budget, complete, "updatedAt") ON user_profiles TO twiggy_runtime;
GRANT UPDATE (label, text, city, lat, lng, simulated, "updatedAt") ON addresses TO twiggy_runtime;
GRANT UPDATE ("revokedAt") ON evaluation_tokens TO twiggy_runtime;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY mapped_user ON users FOR SELECT TO twiggy_runtime
  USING (id::text = current_setting('twiggy.owner', true)
    OR "supabaseId"::text = current_setting('twiggy.subject', true));
CREATE POLICY new_identity ON users FOR INSERT TO twiggy_runtime
  WITH CHECK (id::text = current_setting('twiggy.owner', true)
    AND (kind = 'evaluation' OR "supabaseId"::text = current_setting('twiggy.subject', true)));
CREATE POLICY own_profile ON user_profiles TO twiggy_runtime
  USING ("userId"::text = current_setting('twiggy.owner', true))
  WITH CHECK ("userId"::text = current_setting('twiggy.owner', true));
CREATE POLICY own_address ON addresses TO twiggy_runtime
  USING ("userId"::text = current_setting('twiggy.owner', true))
  WITH CHECK ("userId"::text = current_setting('twiggy.owner', true));
CREATE POLICY presented_token ON evaluation_tokens FOR SELECT TO twiggy_runtime
  USING (digest = current_setting('twiggy.digest', true));
CREATE POLICY issue_token ON evaluation_tokens FOR INSERT TO twiggy_runtime
  WITH CHECK ("userId"::text = current_setting('twiggy.owner', true)
    AND digest = current_setting('twiggy.digest', true));
CREATE POLICY revoke_token ON evaluation_tokens FOR UPDATE TO twiggy_runtime
  USING (digest = current_setting('twiggy.digest', true) AND "revokedAt" IS NULL)
  WITH CHECK (digest = current_setting('twiggy.digest', true) AND "revokedAt" IS NOT NULL);
COMMIT;
