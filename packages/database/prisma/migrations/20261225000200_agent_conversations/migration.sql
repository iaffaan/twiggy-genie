BEGIN;
SET LOCAL search_path TO twiggy;

-- Additive Phase 7B migration: persistent multi-turn conversation state.
-- Supports both registered and evaluation users under strict owner RLS.
-- Authorized for hosted deployment on 2026-12-25.
CREATE TABLE "agent_conversations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT,
    "context" JSONB NOT NULL DEFAULT '{}'::JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 120),
    CHECK (jsonb_typeof(context) = 'object'),
    CHECK (octet_length(context::text) <= 65536),
    CHECK (NOT (context::text ~ '"confirmationId"\s*:')),
    CHECK (NOT (context::text ~ 'tg_(eval|del)_')),
    CHECK (NOT (context::text ~ 'AIza[0-9A-Za-z_-]{20,}')),
    CONSTRAINT "agent_conversations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "agent_messages" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "sequence" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (role IN ('user', 'assistant')),
    CHECK (char_length(content) BETWEEN 1 AND 8000),
    CHECK (sequence >= 1),
    CHECK (metadata IS NULL OR (jsonb_typeof(metadata) = 'object' AND octet_length(metadata::text) <= 16384)),
    CHECK (NOT (content ~ 'tg_(eval|del)_[0-9A-Za-z_-]{43}')),
    CONSTRAINT "agent_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "agent_conversations_userId_updatedAt_idx" ON "agent_conversations"("userId", "updatedAt" DESC);
CREATE UNIQUE INDEX "agent_messages_conversationId_sequence_key" ON "agent_messages"("conversationId", "sequence");
CREATE INDEX "agent_messages_userId_conversationId_idx" ON "agent_messages"("userId", "conversationId");

ALTER TABLE "agent_conversations"
  ADD CONSTRAINT "agent_conversations_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "agent_messages"
  ADD CONSTRAINT "agent_messages_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "agent_messages"
  ADD CONSTRAINT "agent_messages_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "agent_conversations"("id")
  ON DELETE CASCADE ON UPDATE RESTRICT;

REVOKE ALL ON TABLE "agent_conversations", "agent_messages" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE "agent_conversations" TO twiggy_runtime;
GRANT UPDATE (title, context, "updatedAt") ON TABLE "agent_conversations" TO twiggy_runtime;
GRANT SELECT, INSERT ON TABLE "agent_messages" TO twiggy_runtime;

ALTER TABLE "agent_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_messages" ENABLE ROW LEVEL SECURITY;

CREATE POLICY read_own_conversations ON "agent_conversations" FOR SELECT TO twiggy_runtime
  USING ("userId"::text = current_setting('twiggy.owner', true));

CREATE POLICY insert_own_conversations ON "agent_conversations" FOR INSERT TO twiggy_runtime
  WITH CHECK (
    "userId"::text = current_setting('twiggy.owner', true)
    AND EXISTS (
      SELECT 1 FROM twiggy."users" u
      WHERE u.id = "userId" AND u.active = true
    )
  );

CREATE POLICY update_own_conversations ON "agent_conversations" FOR UPDATE TO twiggy_runtime
  USING ("userId"::text = current_setting('twiggy.owner', true))
  WITH CHECK ("userId"::text = current_setting('twiggy.owner', true));

CREATE POLICY delete_own_conversations ON "agent_conversations" FOR DELETE TO twiggy_runtime
  USING ("userId"::text = current_setting('twiggy.owner', true));

CREATE POLICY own_messages ON "agent_messages" FOR SELECT TO twiggy_runtime
  USING (
    "userId"::text = current_setting('twiggy.owner', true)
    AND EXISTS (
      SELECT 1 FROM twiggy."agent_conversations" c
      WHERE c.id = "conversationId" AND c."userId"::text = current_setting('twiggy.owner', true)
    )
  );

CREATE POLICY insert_own_message ON "agent_messages" FOR INSERT TO twiggy_runtime
  WITH CHECK (
    "userId"::text = current_setting('twiggy.owner', true)
    AND EXISTS (
      SELECT 1 FROM twiggy."agent_conversations" c
      WHERE c.id = "conversationId" AND c."userId"::text = current_setting('twiggy.owner', true)
    )
  );

COMMIT;
