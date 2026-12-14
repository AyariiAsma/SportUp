-- AlterEnum NotificationType
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENT_WAITLIST_PROMOTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENT_RUNNING_LATE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'LIVE_BEACON_STARTED';

-- AlterTable: event_participants
ALTER TABLE "event_participants"
ADD COLUMN IF NOT EXISTS "isRunningLate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "runningLateMinutes" INTEGER,
ADD COLUMN IF NOT EXISTS "runningLateAt" TIMESTAMP(3);

-- AlterTable: messages
ALTER TABLE "messages"
ADD COLUMN IF NOT EXISTS "clientMessageId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "messages_clientMessageId_key" ON "messages"("clientMessageId");

-- CreateTable: live_beacons
CREATE TABLE IF NOT EXISTS "live_beacons" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "shareToken" TEXT NOT NULL,
  "runSessionId" TEXT,
  "trustedUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "lat" DOUBLE PRECISION,
  "lng" DOUBLE PRECISION,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "lastUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "live_beacons_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "live_beacons_shareToken_key" ON "live_beacons"("shareToken");
CREATE INDEX IF NOT EXISTS "live_beacons_userId_isActive_idx" ON "live_beacons"("userId", "isActive");
CREATE INDEX IF NOT EXISTS "live_beacons_expiresAt_idx" ON "live_beacons"("expiresAt");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'live_beacons_userId_fkey'
  ) THEN
    ALTER TABLE "live_beacons"
    ADD CONSTRAINT "live_beacons_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
