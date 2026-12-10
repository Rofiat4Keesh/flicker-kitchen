-- CreateEnum
CREATE TYPE "CredentialCategory" AS ENUM ('PAYMENT', 'SHIPPING', 'SUPPLIER', 'EMAIL', 'SECURITY', 'ANALYTICS', 'OTHER');

-- CreateEnum
CREATE TYPE "CredentialType" AS ENUM ('API_KEY', 'SECRET_KEY', 'USERNAME', 'PASSWORD', 'SMTP', 'WEBHOOK');

-- CreateEnum
CREATE TYPE "CredentialEnvironment" AS ENUM ('TEST', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "CredentialTestStatus" AS ENUM ('CONNECTED', 'FAILED');

-- CreateTable
CREATE TABLE "IntegrationCredential" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "category" "CredentialCategory" NOT NULL,
    "type" "CredentialType" NOT NULL,
    "name" TEXT NOT NULL,
    "environment" "CredentialEnvironment" NOT NULL,
    "description" TEXT,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "valueUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "testStatus" "CredentialTestStatus",
    "testMessage" TEXT,
    "testedAt" TIMESTAMP(3),
    "createdByName" TEXT NOT NULL,
    "updatedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationCredential_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IntegrationCredential_provider_idx" ON "IntegrationCredential"("provider");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationCredential_provider_environment_name_key" ON "IntegrationCredential"("provider", "environment", "name");

