-- CreateEnum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ClubType') THEN
    CREATE TYPE "ClubType" AS ENUM ('SPORT_COMMUNITY', 'LOCAL_CLUB');
  END IF;
END $$;

-- AlterTable: clubs
ALTER TABLE "clubs"
ADD COLUMN IF NOT EXISTS "type" "ClubType" NOT NULL DEFAULT 'LOCAL_CLUB',
ADD COLUMN IF NOT EXISTS "isOfficial" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "clubs_type_idx" ON "clubs"("type");
CREATE UNIQUE INDEX IF NOT EXISTS "clubs_sport_community_unique_sport_idx"
  ON "clubs"("sportId")
  WHERE "type" = 'SPORT_COMMUNITY';
CREATE UNIQUE INDEX IF NOT EXISTS "clubs_local_sport_city_slug_idx"
  ON "clubs"("sportId", "city", "slug")
  WHERE "type" = 'LOCAL_CLUB';

-- AlterTable: partner_requests
ALTER TABLE "partner_requests"
ADD COLUMN IF NOT EXISTS "clubId" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'partner_requests_clubId_fkey'
  ) THEN
    ALTER TABLE "partner_requests"
    ADD CONSTRAINT "partner_requests_clubId_fkey"
    FOREIGN KEY ("clubId") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "partner_requests_clubId_idx" ON "partner_requests"("clubId");

-- AlterTable: user_settings
ALTER TABLE "user_settings"
ADD COLUMN IF NOT EXISTS "showOnLeaderboard" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "leaderboardAlias" TEXT;
