import { getEnviaConfig, listEnviaBranches, type EnviaBranch } from "@/lib/envia";
import { parsePostalCode } from "@/modules/orders/shipping-rates";

export type CarrierBranch = EnviaBranch;

/** Máximo de sucursales que se muestran en el checkout (las más cercanas). */
export const MAX_BRANCHES = 8;

/** El catálogo de sucursales es público; sin config se usa el de producción. */
function queriesConfig(): { queriesBaseUrl: string } {
  return { queriesBaseUrl: getEnviaConfig()?.queriesBaseUrl ?? "https://queries.envia.com" };
}

/** Sucursales de Andreani cerca de un CP. Lanza `EnviaError` si Envia no responde. */
export async function branchesForPostalCode(postalCode: string | null | undefined): Promise<CarrierBranch[]> {
  const code = parsePostalCode(postalCode);
  if (code === null) return [];
  const branches = await listEnviaBranches(queriesConfig(), String(code));
  return branches.slice(0, MAX_BRANCHES);
}

/** Busca la sucursal elegida entre las del CP, para no confiar en lo que manda el navegador. */
export async function findCarrierBranch(
  postalCode: string | null | undefined,
  branchCode: string | null | undefined,
): Promise<{ ok: true; branch: CarrierBranch } | { ok: false; error: string }> {
  if (!branchCode) return { ok: false, error: "Elegí la sucursal de Andreani donde retirás." };
  try {
    const branches = await branchesForPostalCode(postalCode);
    const branch = branches.find((b) => b.code === branchCode);
    if (!branch) return { ok: false, error: "La sucursal elegida no corresponde a tu código postal. Elegila de nuevo." };
    return { ok: true, branch };
  } catch (error) {
    console.error("[envia] No se pudieron validar las sucursales:", error instanceof Error ? error.message : error);
    return { ok: false, error: "No pudimos consultar las sucursales de Andreani. Probá de nuevo en unos minutos." };
  }
}
