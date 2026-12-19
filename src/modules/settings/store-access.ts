import { db } from "@/lib/db";

/**
 * Estado del interruptor "Tienda abierta / cerrada" (modo Próximamente).
 *
 * Se lee aparte del resto de la configuración para que, si la migración
 * `20261219120000_store_open` todavía no se aplicó, la tienda siga funcionando
 * (abierta) en vez de romperse.
 */

export interface StoreAccessState {
  open: boolean;
  /** false si la columna todavía no existe en la base (falta la migración). */
  available: boolean;
}

function isMissingColumn(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2022";
}

/** Lectura directa, sin caché. */
export async function readStoreAccess(): Promise<StoreAccessState> {
  try {
    const row = await db.storeSettings.findUnique({
      where: { id: 1 },
      select: { storeOpen: true },
    });
    return { open: row?.storeOpen ?? true, available: true };
  } catch (error) {
    if (isMissingColumn(error)) return { open: true, available: false };
    throw error;
  }
}

/**
 * Lectura para el proxy (corre en cada página): guarda el valor unos segundos
 * por instancia para no consultar la base en cada visita. Si la base falla,
 * usa el último valor conocido (o abierta si nunca se leyó).
 */
const PROXY_TTL_MS = 10_000;
let cached: { open: boolean; at: number } | null = null;

export async function isStoreOpenForProxy(): Promise<boolean> {
  const now = Date.now();
  if (cached && now - cached.at < PROXY_TTL_MS) return cached.open;
  try {
    const { open } = await readStoreAccess();
    cached = { open, at: now };
    return open;
  } catch (error) {
    console.error("[store-access] No se pudo leer el estado de la tienda", error);
    return cached?.open ?? true;
  }
}

/** Tras cambiar el interruptor: esta instancia deja de usar el valor guardado. */
export function forgetCachedStoreAccess() {
  cached = null;
}
