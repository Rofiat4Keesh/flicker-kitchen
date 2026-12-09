-- Supplier (dropshipping) orders, placed only after admin approval. Additive: no existing data is changed.
ALTER TABLE "Product" ADD COLUMN "supplierVariantId" TEXT;

CREATE TYPE "SupplierOrderStatus" AS ENUM ('APPROVED', 'REJECTED', 'SUBMITTING', 'SUBMITTED', 'FAILED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED');

CREATE TABLE "SupplierOrder" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "status" "SupplierOrderStatus" NOT NULL,
    "externalNumber" TEXT NOT NULL,
    "externalId" TEXT,
    "externalPayId" TEXT,
    "externalStatus" TEXT,
    "sandbox" BOOLEAN NOT NULL,
    "shipTo" TEXT NOT NULL,
    "logisticName" TEXT,
    "trackingNumber" TEXT,
    "supplierPaidAt" TIMESTAMP(3),
    "request" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedByName" TEXT,
    "rejectReason" TEXT,
    "shipmentId" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupplierOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SupplierOrder_externalNumber_key" ON "SupplierOrder"("externalNumber");
CREATE UNIQUE INDEX "SupplierOrder_shipmentId_key" ON "SupplierOrder"("shipmentId");
CREATE INDEX "SupplierOrder_status_idx" ON "SupplierOrder"("status");
CREATE UNIQUE INDEX "SupplierOrder_orderId_supplierId_key" ON "SupplierOrder"("orderId", "supplierId");

ALTER TABLE "SupplierOrder" ADD CONSTRAINT "SupplierOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierOrder" ADD CONSTRAINT "SupplierOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierOrder" ADD CONSTRAINT "SupplierOrder_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
