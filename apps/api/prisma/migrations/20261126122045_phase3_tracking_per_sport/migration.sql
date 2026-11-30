-- AlterTable
ALTER TABLE "run_sessions" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "trackingMode" TEXT NOT NULL DEFAULT 'GPS';

