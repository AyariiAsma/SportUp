-- Versioned migration reconciling Dec 1 additions safely without --accept-data-loss
-- Idempotent guards prevent errors on databases that already ran db push.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_expiresAt_idx" ON "password_reset_tokens"("expiresAt");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_userId_expiresAt_idx" ON "password_reset_tokens"("userId", "expiresAt");

DO $$ BEGIN
  ALTER TABLE "password_reset_tokens"
    ADD CONSTRAINT "password_reset_tokens_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "oauth_accounts" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "email" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "oauth_accounts_provider_providerId_key" ON "oauth_accounts"("provider", "providerId");
CREATE INDEX IF NOT EXISTS "oauth_accounts_userId_idx" ON "oauth_accounts"("userId");

DO $$ BEGIN
  ALTER TABLE "oauth_accounts"
    ADD CONSTRAINT "oauth_accounts_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "points_transactions" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sportId" TEXT NOT NULL,
  "activityId" TEXT,
  "eventId" TEXT,
  "ruleKey" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unitValue" DOUBLE PRECISION NOT NULL,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "voidedAt" TIMESTAMP(3),
  CONSTRAINT "points_transactions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "points_transactions_userId_sportId_idx" ON "points_transactions"("userId", "sportId");
CREATE INDEX IF NOT EXISTS "points_transactions_userId_createdAt_idx" ON "points_transactions"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "points_transactions_activityId_idx" ON "points_transactions"("activityId");

DO $$ BEGIN
  ALTER TABLE "points_transactions"
    ADD CONSTRAINT "points_transactions_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "points_transactions"
    ADD CONSTRAINT "points_transactions_sportId_fkey"
    FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Ensure General sport exists and backfill any NULL posts before enforcing NOT NULL
INSERT INTO "sports" ("id", "name", "label", "icon", "color", "trackingMode", "isActive", "createdAt")
VALUES ('sport_general_default', 'general', 'General', 'chatbubble-ellipses', '#64748B', 'TIMER', true, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

UPDATE "posts" p
SET "sportId" = e."sportId"
FROM "events" e
WHERE p."eventId" = e."id" AND p."sportId" IS NULL AND e."sportId" IS NOT NULL;

UPDATE "posts" p
SET "sportId" = r."sportId"
FROM "run_sessions" r
WHERE p."runSessionId" = r."id" AND p."sportId" IS NULL AND r."sportId" IS NOT NULL;

UPDATE "posts"
SET "sportId" = (SELECT "id" FROM "sports" WHERE "name" = 'general' LIMIT 1)
WHERE "sportId" IS NULL;

ALTER TABLE "posts" ALTER COLUMN "sportId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "posts_sportId_createdAt_idx" ON "posts"("sportId", "createdAt");
