-- Additive admin-managed payment gateway configuration. No data is rewritten.
ALTER TABLE "settings" ADD COLUMN "paymentGatewayMode" TEXT NOT NULL DEFAULT 'TEST';
ALTER TABLE "settings" ADD COLUMN "paymentIntegrationId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "settings" ADD COLUMN "paymentConfigVersion" INTEGER NOT NULL DEFAULT 0;
