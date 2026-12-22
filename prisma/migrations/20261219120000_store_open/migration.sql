-- Modo "Próximamente": interruptor Tienda abierta / cerrada (aditiva, abierta por defecto)
ALTER TABLE "store_settings" ADD COLUMN "store_open" BOOLEAN NOT NULL DEFAULT true;
