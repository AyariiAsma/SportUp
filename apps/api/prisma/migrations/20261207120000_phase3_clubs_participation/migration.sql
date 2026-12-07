-- Phase 3: Clubs, Create and Participate

DO $$ BEGIN
  CREATE TYPE "ClubPrivacy" AS ENUM ('OPEN', 'APPROVAL', 'INVITE_ONLY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ClubMemberStatus" AS ENUM ('ACTIVE', 'PENDING', 'BANNED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ClubCreationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TYPE "ClubRole" ADD VALUE IF NOT EXISTS 'MODERATOR';
ALTER TYPE "ClubRole" ADD VALUE IF NOT EXISTS 'CLUB_ADMIN';

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_JOIN_REQUEST';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_REQUEST_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_REQUEST_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_EVENT_CREATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_ANNOUNCEMENT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_CREATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CLUB_CREATION_REJECTED';

-- Extend clubs table
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "sportId" TEXT;
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "region" TEXT;
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "privacy" "ClubPrivacy" NOT NULL DEFAULT 'OPEN';
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "createdById" TEXT;
ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "memberCount" INTEGER NOT NULL DEFAULT 0;

-- Backfill slug, privacy, and memberCount for existing rows
UPDATE "clubs"
SET
  "slug" = COALESCE(
    "slug",
    TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || LEFT("id", 6)
  ),
  "privacy" = CASE WHEN "isPrivate" = true THEN 'APPROVAL'::"ClubPrivacy" ELSE 'OPEN'::"ClubPrivacy" END,
  "memberCount" = (
    SELECT COUNT(*)::INTEGER FROM "club_members" cm WHERE cm."clubId" = "clubs"."id"
  );

ALTER TABLE "clubs" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "clubs_slug_key" ON "clubs"("slug");
CREATE INDEX IF NOT EXISTS "clubs_sportId_city_idx" ON "clubs"("sportId", "city");
CREATE INDEX IF NOT EXISTS "clubs_privacy_idx" ON "clubs"("privacy");

DO $$ BEGIN
  ALTER TABLE "clubs" ADD CONSTRAINT "clubs_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clubs" ADD CONSTRAINT "clubs_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Extend club_members table
ALTER TABLE "club_members" ADD COLUMN IF NOT EXISTS "status" "ClubMemberStatus" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "club_members" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "club_members_clubId_status_idx" ON "club_members"("clubId", "status");

-- Extend club_posts table
ALTER TABLE "club_posts" ADD COLUMN IF NOT EXISTS "isAnnouncement" BOOLEAN NOT NULL DEFAULT false;

-- Extend events and posts to link to clubs
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "clubId" TEXT;
CREATE INDEX IF NOT EXISTS "events_clubId_idx" ON "events"("clubId");
DO $$ BEGIN
  ALTER TABLE "events" ADD CONSTRAINT "events_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "clubId" TEXT;
CREATE INDEX IF NOT EXISTS "posts_clubId_idx" ON "posts"("clubId");
DO $$ BEGIN
  ALTER TABLE "posts" ADD CONSTRAINT "posts_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Club creation requests table
CREATE TABLE IF NOT EXISTS "club_creation_requests" (
  "id" TEXT NOT NULL,
  "requesterId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sportId" TEXT,
  "city" TEXT,
  "region" TEXT,
  "privacy" "ClubPrivacy" NOT NULL DEFAULT 'OPEN',
  "avatarUrl" TEXT,
  "coverUrl" TEXT,
  "status" "ClubCreationRequestStatus" NOT NULL DEFAULT 'PENDING',
  "reviewNote" TEXT,
  "reviewedById" TEXT,
  "createdClubId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "club_creation_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "club_creation_requests_requesterId_idx" ON "club_creation_requests"("requesterId");
CREATE INDEX IF NOT EXISTS "club_creation_requests_status_idx" ON "club_creation_requests"("status");

DO $$ BEGIN
  ALTER TABLE "club_creation_requests" ADD CONSTRAINT "club_creation_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "club_creation_requests" ADD CONSTRAINT "club_creation_requests_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Runtime settings table (e.g. clubCreationPolicy)
CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

ALTER TABLE "app_settings" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

INSERT INTO "app_settings" ("key", "value", "updatedAt")
VALUES ('clubCreationPolicy', '"ADMIN_ONLY"'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
