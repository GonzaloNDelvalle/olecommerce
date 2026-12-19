/**
 * Aplica las migraciones pendientes de Prisma durante la build, SOLO en los
 * deploys de producción de Vercel (VERCEL_ENV=production).
 *
 * Las vistas previas usan la misma base que producción: por eso en preview y en
 * local no se migra nada, así un PR sin aprobar nunca toca la base real.
 *
 * Usa `prisma migrate deploy` (solo aplica migraciones ya escritas; nunca
 * resetea ni genera). Si falla, la build falla y queda la versión anterior.
 * Prefiere DIRECT_URL (conexión directa de Neon, sin pooler) para migrar.
 */
import { execSync } from "node:child_process";

const vercelEnv = process.env.VERCEL_ENV;

if (vercelEnv !== "production") {
  console.log(`[migrate-on-deploy] Sin migraciones: VERCEL_ENV=${vercelEnv ?? "(local)"}.`);
  process.exit(0);
}

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate-on-deploy] Falta DIRECT_URL o DATABASE_URL.");
  process.exit(1);
}

console.log("[migrate-on-deploy] Producción: aplicando migraciones pendientes (prisma migrate deploy)…");
execSync("prisma migrate deploy", {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});
console.log("[migrate-on-deploy] Migraciones al día.");
