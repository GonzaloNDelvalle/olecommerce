import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

function hostOf(url?: string): string | null {
  try {
    return url ? new URL(url).hostname.replace("-pooler", "") : null;
  } catch {
    return null;
  }
}

/**
 * Salvaguarda para scripts que ESCRIBEN datos (seed, admin:create).
 *
 * El `DATABASE_URL` del `.env` local es el de PRODUCCIÓN. Se permite correr solo si:
 *  - la base es la de pruebas (`.env.e2e`), o
 *  - se confirma a propósito con `ALLOW_PROD_DB=yes` en la línea de comandos.
 */
export function assertSafeDatabase(scriptName: string) {
  const current = hostOf(process.env.DATABASE_URL);
  const e2eHost = existsSync(".env.e2e") ? hostOf(parse(readFileSync(".env.e2e")).DATABASE_URL) : null;

  if (!current) throw new Error("Falta DATABASE_URL.");
  if (e2eHost && current === e2eHost) return;
  if (process.env.ALLOW_PROD_DB === "yes") {
    console.warn(`⚠️  ${scriptName} va a escribir en la base ${current} (ALLOW_PROD_DB=yes).`);
    return;
  }
  throw new Error(
    `${scriptName} se cancela: ${current} no es la base de pruebas y puede ser PRODUCCIÓN. ` +
      "Si es lo que querés, repetilo con ALLOW_PROD_DB=yes (PowerShell: $env:ALLOW_PROD_DB='yes').",
  );
}
