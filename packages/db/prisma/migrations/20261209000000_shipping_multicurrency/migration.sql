-- Hybrid shipping zones, product weight/dimensions, GBP/EUR display currencies, automatic/manual exchange rates.
-- Purely additive: new enum values, nullable or defaulted columns and a new table. Existing rows are unchanged
-- (existing exchange rates become kind = 'MANUAL', which they are).


ALTER TYPE "Currency" ADD VALUE 'GBP';
ALTER TYPE "Currency" ADD VALUE 'EUR';

-- AlterTable
ALTER TABLE "ExchangeRate" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "exchangeRatesAtOrder" JSONB,
ADD COLUMN     "shippingChargeableKg" DECIMAL(10,3),
ADD COLUMN     "shippingEstimate" TEXT,
ADD COLUMN     "shippingZoneName" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "heightCm" DECIMAL(10,1),
ADD COLUMN     "lengthCm" DECIMAL(10,1),
ADD COLUMN     "weightKg" DECIMAL(10,3),
ADD COLUMN     "widthCm" DECIMAL(10,1);

-- CreateTable
CREATE TABLE "ShippingZone" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "states" TEXT[],
    "estimate" TEXT,
    "baseFee" DECIMAL(12,2),
    "perKgFee" DECIMAL(12,2),
    "includedKg" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "volumetricDivisor" INTEGER NOT NULL DEFAULT 5000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingZone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShippingZone_name_key" ON "ShippingZone"("name");

