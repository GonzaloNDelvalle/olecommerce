-- Conector con el sistema de gestión: solo agrega tablas y columnas opcionales.
CREATE TYPE "ConnectorEventStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'NEEDS_REVIEW');

ALTER TABLE "products" ADD COLUMN "external_key" VARCHAR(100);
CREATE UNIQUE INDEX "products_external_key_key" ON "products"("external_key");

ALTER TABLE "product_variants" ADD COLUMN "cash_price" DECIMAL(10,2);

CREATE TABLE "connector_events" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "ConnectorEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "http_status" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    CONSTRAINT "connector_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "connector_events_event_id_key" ON "connector_events"("event_id");
CREATE INDEX "connector_events_status_next_attempt_at_idx" ON "connector_events"("status", "next_attempt_at");

CREATE TABLE "connector_inbound" (
    "event_id" VARCHAR(64) NOT NULL,
    "status" INTEGER NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "connector_inbound_pkey" PRIMARY KEY ("event_id")
);
