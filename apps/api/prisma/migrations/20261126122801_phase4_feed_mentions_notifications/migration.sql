-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'POST_MENTION';
ALTER TYPE "NotificationType" ADD VALUE 'NEW_FOLLOWER_POST';
ALTER TYPE "NotificationType" ADD VALUE 'NEW_FOLLOWER_PARTNER';
ALTER TYPE "NotificationType" ADD VALUE 'NEW_FOLLOWER_ACTIVITY';
ALTER TYPE "NotificationType" ADD VALUE 'NEW_MESSAGE';

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "eventId" TEXT;

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "notifyFollowActivity" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyMentions" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyMessages" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyPartnerRequest" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "expoPushToken" TEXT;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

