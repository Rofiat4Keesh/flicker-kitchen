-- MPGS (Mastercard Payment Gateway Services) Hosted Checkout, test mode. Additive only:
-- existing payment records (provider PAYSTACK) are kept unchanged.
ALTER TABLE "PaymentTransaction" ADD COLUMN "checkoutSessionId" TEXT;
ALTER TABLE "PaymentTransaction" ADD COLUMN "successIndicator" TEXT;
