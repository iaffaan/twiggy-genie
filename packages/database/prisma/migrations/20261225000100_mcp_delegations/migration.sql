BEGIN;
SET LOCAL search_path TO twiggy;

-- Additive Phase 7A migration (DEC-090, DEC-092): short-lived, audience-scoped, revocable
-- server-held MCP delegation credentials for registered users.
-- Authorized for hosted deployment on 2026-12-25.
CREATE TABLE "mcp_delegations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "scope" TEXT[] NOT NULL DEFAULT ARRAY['mcp:tools']::TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CHECK (digest ~ '^[0-9a-f]{64}$'),
    CHECK (audience = 'mcp:twiggy'),
    CHECK (scope = ARRAY['mcp:tools']::TEXT[]),
    CHECK ("expiresAt" > "createdAt" AND "expiresAt" <= "createdAt" + interval '10 minutes'),
    CONSTRAINT "mcp_delegations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mcp_delegations_digest_key" ON "mcp_delegations"("digest");
CREATE INDEX "mcp_delegations_userId_revokedAt_expiresAt_idx" ON "mcp_delegations"("userId", "revokedAt", "expiresAt");
CREATE INDEX "mcp_delegations_expiresAt_idx" ON "mcp_delegations"("expiresAt");

ALTER TABLE "mcp_delegations"
  ADD CONSTRAINT "mcp_delegations_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

REVOKE ALL ON TABLE "mcp_delegations" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE "mcp_delegations" TO twiggy_runtime;
GRANT UPDATE ("revokedAt") ON TABLE "mcp_delegations" TO twiggy_runtime;

ALTER TABLE "mcp_delegations" ENABLE ROW LEVEL SECURITY;

CREATE POLICY read_delegation ON "mcp_delegations" FOR SELECT TO twiggy_runtime
  USING (
    digest = current_setting('twiggy.delegation_digest', true)
    OR "userId"::text = current_setting('twiggy.owner', true)
  );

CREATE POLICY issue_delegation ON "mcp_delegations" FOR INSERT TO twiggy_runtime
  WITH CHECK (
    "userId"::text = current_setting('twiggy.owner', true)
    AND digest = current_setting('twiggy.delegation_digest', true)
    AND audience = 'mcp:twiggy'
    AND scope = ARRAY['mcp:tools']::TEXT[]
    AND "revokedAt" IS NULL
    AND EXISTS (
      SELECT 1 FROM twiggy."users" u
      WHERE u.id = "userId" AND u.kind = 'registered' AND u.active = true
    )
  );

CREATE POLICY revoke_delegation ON "mcp_delegations" FOR UPDATE TO twiggy_runtime
  USING (
    (
      digest = current_setting('twiggy.delegation_digest', true)
      OR "userId"::text = current_setting('twiggy.owner', true)
    )
    AND "revokedAt" IS NULL
  )
  WITH CHECK (
    (
      digest = current_setting('twiggy.delegation_digest', true)
      OR "userId"::text = current_setting('twiggy.owner', true)
    )
    AND "revokedAt" IS NOT NULL
  );

COMMIT;
