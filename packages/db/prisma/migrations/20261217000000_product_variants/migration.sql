-- CreateEnum
CREATE TYPE "VariantSuggestionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "sku" TEXT,
ADD COLUMN     "variantId" TEXT,
ADD COLUMN     "variantLabel" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "mergedIntoId" TEXT,
ADD COLUMN     "optionNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "supplierProductId" TEXT;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "variantId" TEXT;

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "optionKey" TEXT NOT NULL,
    "sku" TEXT,
    "priceAmount" DECIMAL(12,2) NOT NULL,
    "compareAtAmount" DECIMAL(12,2),
    "stockQuantity" INTEGER NOT NULL DEFAULT 0,
    "weightKg" DECIMAL(10,3),
    "lengthCm" DECIMAL(10,1),
    "widthCm" DECIMAL(10,1),
    "heightCm" DECIMAL(10,1),
    "imageId" TEXT,
    "supplierSku" TEXT,
    "supplierVariantId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "sourceProductId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VariantGroupSuggestion" (
    "id" TEXT NOT NULL,
    "status" "VariantSuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "source" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "productIds" TEXT[],
    "optionNames" TEXT[],
    "proposal" JSONB NOT NULL,
    "parentProductId" TEXT,
    "reviewNote" TEXT,
    "reviewedByName" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VariantGroupSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_sku_key" ON "ProductVariant"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_supplierVariantId_key" ON "ProductVariant"("supplierVariantId");

-- CreateIndex
CREATE INDEX "ProductVariant_supplierSku_idx" ON "ProductVariant"("supplierSku");

-- CreateIndex
CREATE INDEX "ProductVariant_sourceProductId_idx" ON "ProductVariant"("sourceProductId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_optionKey_key" ON "ProductVariant"("productId", "optionKey");

-- CreateIndex
CREATE UNIQUE INDEX "VariantGroupSuggestion_signature_key" ON "VariantGroupSuggestion"("signature");

-- CreateIndex
CREATE INDEX "VariantGroupSuggestion_status_createdAt_idx" ON "VariantGroupSuggestion"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Product_supplierProductId_idx" ON "Product"("supplierProductId");

-- CreateIndex
CREATE INDEX "Product_mergedIntoId_idx" ON "Product"("mergedIntoId");

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "ProductImage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

