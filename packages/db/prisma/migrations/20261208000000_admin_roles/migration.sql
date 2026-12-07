-- Expands Admin Portal roles. Non-destructive: existing accounts keep their access.
--   OWNER -> SUPER_ADMIN, STAFF -> ADMIN (renamed in place, no rows rewritten).
ALTER TYPE "AdminRole" RENAME VALUE 'OWNER' TO 'SUPER_ADMIN';
ALTER TYPE "AdminRole" RENAME VALUE 'STAFF' TO 'ADMIN';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'PRODUCT_MANAGER';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'ORDER_MANAGER';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'FINANCE_MANAGER';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'SUPPORT_STAFF';

-- First-login password change and password age.
ALTER TABLE "AdminUser" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AdminUser" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
