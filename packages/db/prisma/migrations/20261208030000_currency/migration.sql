-- Exchange-rate history and store settings; rate snapshot columns on Order.
-- Purely additive: new tables and nullable columns only; existing orders keep their stored amounts.

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "displayCurrency" "Currency",
ADD COLUMN     "exchangeRateObservedAt" TIMESTAMP(3),
ADD COLUMN     "exchangeRateSource" TEXT,
ADD COLUMN     "usdRateAtOrder" DECIMAL(18,6);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "baseCurrency" "Currency" NOT NULL,
    "quoteCurrency" "Currency" NOT NULL,
    "rate" DECIMAL(18,6) NOT NULL,
    "source" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedByName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "ExchangeRate_baseCurrency_quoteCurrency_createdAt_idx" ON "ExchangeRate"("baseCurrency", "quoteCurrency", "createdAt");

