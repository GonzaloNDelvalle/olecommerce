import { config as loadEnv } from "dotenv";
import { cancelEnviaLabel, generateEnviaLabel, getEnviaConfig, listEnviaBranches, rateEnvia } from "../src/lib/envia";
import { pickAndreaniServices } from "../src/modules/shipping/envia-shipping";
import { buildBagPackage } from "../src/modules/shipping/packaging";

/**
 * Prueba contra Envia (no toca la base de datos). Token en .env.local.
 *
 *   pnpm tsx scripts/envia-sandbox-check.ts
 *     Sandbox: cotiza, lista sucursales, crea una etiqueta de prueba, la rastrea,
 *     dispara el webhook de prueba y la cancela.
 *
 *   ENVIA_ENV=production pnpm tsx scripts/envia-sandbox-check.ts
 *     Producción, SOLO LECTURA: cotiza y lista sucursales (gratis). Nunca compra etiquetas.
 */
loadEnv({ path: ".env.local" });
loadEnv();

const DESTINATIONS = [
  { label: "CABA", postalCode: "1425", city: "Ciudad Autónoma de Buenos Aires", state: "DF" },
  { label: "Córdoba", postalCode: "5000", city: "Córdoba", state: "CB" },
];

async function main(): Promise<void> {
  const isProduction = process.env.ENVIA_ENV?.trim().toLowerCase() === "production";
  const config = getEnviaConfig();
  if (!config) throw new Error("Falta ENVIA_API_TOKEN en .env.local.");

  const bag = buildBagPackage([{ weightGrams: 400, quantity: 2 }]);
  if (!bag) throw new Error("No se pudo armar la bolsa.");
  console.info("Bolsa:", bag);

  for (const destination of DESTINATIONS) {
    const rates = await rateEnvia(config, { destination, bag, declaredValue: 60000 });
    console.info(`\n[${destination.label}] servicios de Andreani:`);
    for (const rate of rates) console.info(`  - ${rate.service} (${rate.serviceDescription}): $${rate.totalPrice} · ${rate.deliveryEstimate ?? "s/d"}`);
    const picked = pickAndreaniServices(rates);
    console.info("  elegido domicilio:", picked.home?.service ?? "ninguno", "| sucursal:", picked.branch?.service ?? "ninguno");
  }

  const branches = await listEnviaBranches(config, "5000");
  console.info(`\nSucursales en CP 5000: ${branches.length}`, branches.slice(0, 3));

  if (isProduction) {
    console.info("\nProducción: solo lectura, no se crean etiquetas (se cobran). Listo.");
    return;
  }

  const cordoba = DESTINATIONS[1];
  const rates = await rateEnvia(config, { destination: cordoba, bag, declaredValue: 60000 });
  const home = pickAndreaniServices(rates).home;
  if (!home) throw new Error("El sandbox no devolvió servicio a domicilio para Córdoba.");

  const label = await generateEnviaLabel(config, {
    orderReference: "OL-SANDBOX",
    service: home.service,
    declaredValue: 60000,
    bag,
    destination: {
      name: "Prueba Sandbox",
      email: config.origin.email || "prueba@example.com",
      phone: config.origin.phone || "1100000000",
      street: "Av. Colón",
      number: "100",
      reference: null,
      city: cordoba.city,
      state: cordoba.state,
      postalCode: cordoba.postalCode,
      identificationNumber: "30111222",
      branchCode: null,
    },
  });
  console.info("\nEtiqueta creada:", label);

  const headers = { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" };
  const track = await fetch(`${config.shipBaseUrl}/ship/generaltrack/`, {
    method: "POST",
    headers,
    body: JSON.stringify({ trackingNumbers: [label.trackingNumber] }),
  });
  console.info("\nSeguimiento:", track.status, JSON.stringify(await track.json()).slice(0, 600));

  const hook = await fetch(`${config.shipBaseUrl}/ship/webhooktest/`, {
    method: "POST",
    headers,
    body: JSON.stringify({ carrier: "andreani", trackingNumber: label.trackingNumber, status: "Shipped" }),
  });
  console.info("\nWebhook de prueba:", hook.status, (await hook.text()).slice(0, 300));

  await cancelEnviaLabel(config, label.trackingNumber);
  console.info("\nEtiqueta cancelada. Listo.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
