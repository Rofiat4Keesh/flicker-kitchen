-- CreateEnum
CREATE TYPE "CjCandidateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "CjCandidate" (
    "id" TEXT NOT NULL,
    "pid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "image" TEXT,
    "costUsd" TEXT NOT NULL,
    "cjCategoryId" TEXT NOT NULL,
    "cjCategoryName" TEXT,
    "status" "CjCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "productIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reviewNote" TEXT,
    "reviewedByName" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CjCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CjCandidate_pid_key" ON "CjCandidate"("pid");

-- CreateIndex
CREATE INDEX "CjCandidate_status_firstSeenAt_idx" ON "CjCandidate"("status", "firstSeenAt");

-- CreateIndex
CREATE INDEX "CjCandidate_cjCategoryId_idx" ON "CjCandidate"("cjCategoryId");

