-- Pago en efectivo al retirar en el local
ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'CASH';

-- Medidas por producto
ALTER TABLE "products" ADD COLUMN "measurements" TEXT;
