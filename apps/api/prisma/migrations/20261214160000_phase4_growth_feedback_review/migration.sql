-- Phase 4 Growth: AppFeedback admin inbox and UserSettings.lastReviewPromptAt
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FeedbackCategory') THEN
    CREATE TYPE "FeedbackCategory" AS ENUM ('BUG', 'FEATURE', 'GENERAL');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FeedbackStatus') THEN
    CREATE TYPE "FeedbackStatus" AS ENUM ('NEW', 'IN_REVIEW', 'RESOLVED', 'CLOSED');
  END IF;
END $$;

ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "lastReviewPromptAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "app_feedbacks" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "category" "FeedbackCategory" NOT NULL DEFAULT 'GENERAL',
  "subject" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "appVersion" TEXT,
  "deviceInfo" JSONB,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'NEW',
  "adminNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "app_feedbacks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "app_feedbacks_status_createdAt_idx" ON "app_feedbacks"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "app_feedbacks_userId_createdAt_idx" ON "app_feedbacks"("userId", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_feedbacks_userId_fkey') THEN
    ALTER TABLE "app_feedbacks"
      ADD CONSTRAINT "app_feedbacks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
