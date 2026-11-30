-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SportActivityType" ADD VALUE 'FOOTBALL';
ALTER TYPE "SportActivityType" ADD VALUE 'BASKETBALL';
ALTER TYPE "SportActivityType" ADD VALUE 'TENNIS';
ALTER TYPE "SportActivityType" ADD VALUE 'PADEL';
ALTER TYPE "SportActivityType" ADD VALUE 'FITNESS';

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "sportId" TEXT;

-- AlterTable
ALTER TABLE "run_sessions" ADD COLUMN     "sportId" TEXT;

-- AlterTable
ALTER TABLE "sports" ADD COLUMN     "trackingMode" TEXT NOT NULL DEFAULT 'GPS';

-- CreateTable
CREATE TABLE "user_preferred_sports" (
    "userId" TEXT NOT NULL,
    "sportId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferred_sports_pkey" PRIMARY KEY ("userId","sportId")
);

-- CreateIndex
CREATE INDEX "user_preferred_sports_sportId_idx" ON "user_preferred_sports"("sportId");

-- CreateIndex
CREATE INDEX "posts_sportId_idx" ON "posts"("sportId");

-- CreateIndex
CREATE INDEX "run_sessions_sportId_idx" ON "run_sessions"("sportId");

-- AddForeignKey
ALTER TABLE "user_preferred_sports" ADD CONSTRAINT "user_preferred_sports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferred_sports" ADD CONSTRAINT "user_preferred_sports_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_sessions" ADD CONSTRAINT "run_sessions_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

