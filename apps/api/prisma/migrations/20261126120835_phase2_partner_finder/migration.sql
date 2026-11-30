-- CreateEnum
CREATE TYPE "PartnerRequestStatus" AS ENUM ('OPEN', 'FULL', 'CLOSED');

-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'PARTNER_INTEREST';
ALTER TYPE "NotificationType" ADD VALUE 'PARTNER_ACCEPTED';

-- CreateTable
CREATE TABLE "partner_requests" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "sportId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "locationName" TEXT NOT NULL,
    "city" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "level" "Difficulty" NOT NULL DEFAULT 'INTERMEDIATE',
    "maxPartners" INTEGER NOT NULL DEFAULT 1,
    "acceptedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "PartnerRequestStatus" NOT NULL DEFAULT 'OPEN',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_join_requests" (
    "id" TEXT NOT NULL,
    "partnerRequestId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "message" TEXT,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partner_requests_authorId_idx" ON "partner_requests"("authorId");

-- CreateIndex
CREATE INDEX "partner_requests_sportId_idx" ON "partner_requests"("sportId");

-- CreateIndex
CREATE INDEX "partner_requests_status_idx" ON "partner_requests"("status");

-- CreateIndex
CREATE INDEX "partner_requests_createdAt_idx" ON "partner_requests"("createdAt");

-- CreateIndex
CREATE INDEX "partner_requests_lat_lng_idx" ON "partner_requests"("lat", "lng");

-- CreateIndex
CREATE INDEX "partner_join_requests_requesterId_idx" ON "partner_join_requests"("requesterId");

-- CreateIndex
CREATE INDEX "partner_join_requests_status_idx" ON "partner_join_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "partner_join_requests_partnerRequestId_requesterId_key" ON "partner_join_requests"("partnerRequestId", "requesterId");

-- AddForeignKey
ALTER TABLE "partner_requests" ADD CONSTRAINT "partner_requests_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_requests" ADD CONSTRAINT "partner_requests_sportId_fkey" FOREIGN KEY ("sportId") REFERENCES "sports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_join_requests" ADD CONSTRAINT "partner_join_requests_partnerRequestId_fkey" FOREIGN KEY ("partnerRequestId") REFERENCES "partner_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_join_requests" ADD CONSTRAINT "partner_join_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

