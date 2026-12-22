-- Reemplaza Zipnova por Envia.com (Andreani a domicilio y a sucursal).

-- Los métodos que cotizaban con Zipnova pasan a cotizar con Envia (conserva los datos)
ALTER TYPE "ShippingProvider" RENAME VALUE 'ZIPNOVA' TO 'ENVIA';

-- Envío a sucursal del correo
ALTER TYPE "ShippingMethodType" ADD VALUE 'CARRIER_BRANCH';

-- Datos del envío creado en Envia (el id de Zipnova deja de tener uso)
DROP INDEX IF EXISTS "orders_zipnova_shipment_id_key";

ALTER TABLE "orders" DROP COLUMN "zipnova_shipment_id",
ADD COLUMN     "envia_shipment_id" INTEGER,
ADD COLUMN     "label_url" VARCHAR(500),
ADD COLUMN     "shipping_status" VARCHAR(60),
ADD COLUMN     "shipping_status_at" TIMESTAMP(3),
ADD COLUMN     "tracking_url" VARCHAR(500);

CREATE UNIQUE INDEX "orders_envia_shipment_id_key" ON "orders"("envia_shipment_id");

-- El webhook busca la orden por número de seguimiento
CREATE INDEX "orders_tracking_code_idx" ON "orders"("tracking_code");

-- Avisos de Envia ya procesados (X-Webhook-Id), para ignorar reintentos
CREATE TABLE "shipping_webhook_events" (
    "id" VARCHAR(120) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipping_webhook_events_pkey" PRIMARY KEY ("id")
);
