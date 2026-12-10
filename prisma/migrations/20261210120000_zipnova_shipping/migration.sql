-- CreateEnum
CREATE TYPE "ShippingProvider" AS ENUM ('MANUAL', 'ZIPNOVA');

-- AlterTable
ALTER TABLE "shipping_methods" ADD COLUMN "provider" "ShippingProvider" NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "zipnova_shipment_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "orders_zipnova_shipment_id_key" ON "orders"("zipnova_shipment_id");
