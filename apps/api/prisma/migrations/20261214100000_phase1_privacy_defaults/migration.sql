-- AlterTable
ALTER TABLE "user_settings"
ADD COLUMN IF NOT EXISTS "defaultActivityVisibility" "ActivityVisibility" NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN IF NOT EXISTS "autoPrivacyZone" BOOLEAN NOT NULL DEFAULT true;
