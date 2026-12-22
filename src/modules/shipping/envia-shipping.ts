import { geocodeZipcode, getEnviaConfig, rateEnvia, type EnviaRate } from "@/lib/envia";
import { andreaniFallbackPrice, andreaniZoneFor } from "@/modules/shipping/andreani-tariff";
import { buildBagPackage, type PackageLine } from "@/modules/shipping/packaging";
import { enviaStateCode } from "@/modules/shipping/provinces";
import { parsePostalCode, quoteShipping, type QuotableShippingRule, type ShippingQuote } from "@/modules/orders/shipping-rates";

export type ShippingProviderValue = "MANUAL" | "ENVIA";
export type DeliveryTypeValue = "HOME_DELIVERY" | "CARRIER_BRANCH" | "PICKUP";

/** Servicio de Andreani en Envia para entregar en sucursal. */
export const ANDREANI_BRANCH_SERVICE = "sucursal";

function isBranchService(service: string): boolean {
  return /sucursal|branch/i.test(service);
}

function cheapest(rates: EnviaRate[]): EnviaRate | null {
  return rates.reduce<EnviaRate | null>((best, r) => (best === null || r.totalPrice < best.totalPrice ? r : best), null);
}

/** La opción más barata a domicilio y la más barata a sucursal. */
export function pickAndreaniServices(rates: EnviaRate[]): { home: EnviaRate | null; branch: EnviaRate | null } {
  const priced = rates.filter((r) => r.totalPrice > 0);
  return {
    home: cheapest(priced.filter((r) => !isBranchService(r.service))),
    branch: cheapest(priced.filter((r) => isBranchService(r.service))),
  };
}

/** Lo que se sabe del destino y del paquete; `home`/`branch` null = sin precio en vivo. */
export interface EnviaQuote {
  postalCode: number;
  stateCode: string | null;
  weightGrams: number;
  home: EnviaRate | null;
  branch: EnviaRate | null;
}

/**
 * Cotiza en vivo Andreani (domicilio y sucursal) para un CP. Nunca lanza: si
 * Envia no responde, devuelve los datos del destino sin precios para que se use
 * el tarifario. null solo si el CP no es válido o el carrito está vacío.
 */
export async function quoteEnvia(params: {
  postalCode: string | null | undefined;
  /** Provincia elegida en el checkout, por si el CP no se puede geolocalizar. */
  province?: string | null;
  lines: PackageLine[];
  declaredValue: number;
}): Promise<EnviaQuote | null> {
  const code = parsePostalCode(params.postalCode);
  const bag = buildBagPackage(params.lines);
  if (code === null || bag === null) return null;

  const fallbackState = params.province ? enviaStateCode(params.province) : null;
  const base: EnviaQuote = { postalCode: code, stateCode: fallbackState, weightGrams: bag.weightGrams, home: null, branch: null };

  let place: Awaited<ReturnType<typeof geocodeZipcode>>;
  try {
    place = await geocodeZipcode(String(code));
  } catch (error) {
    logEnviaError("ubicar el CP", error);
    return base;
  }
  if (!place) return base;
  const withPlace: EnviaQuote = { ...base, stateCode: place.stateCode };

  const config = getEnviaConfig();
  if (!config) return withPlace;

  try {
    const rates = await rateEnvia(config, {
      destination: { postalCode: String(code), city: place.city, state: place.stateCode },
      bag,
      declaredValue: params.declaredValue,
    });
    return { ...withPlace, ...pickAndreaniServices(rates) };
  } catch (error) {
    logEnviaError("cotizar", error);
    return withPlace;
  }
}

function logEnviaError(action: string, error: unknown): void {
  console.error(`[envia] No se pudo ${action}:`, error instanceof Error ? error.message : error);
}

export interface QuotableMethod extends QuotableShippingRule {
  provider: ShippingProviderValue;
  type: DeliveryTypeValue;
}

/**
 * Costo final de un método. Con Envia: precio en vivo de Andreani; si no hay,
 * el tarifario de Andreani; si tampoco, la tarifa manual del método. El envío
 * gratis por monto se respeta siempre.
 */
export function quoteMethod(
  method: QuotableMethod,
  params: { postalCode: string | null | undefined; weightGrams: number; subtotal: number },
  envia: EnviaQuote | null,
): ShippingQuote {
  if (method.provider === "ENVIA" && method.type !== "PICKUP" && envia) {
    const free = method.freeShippingThreshold !== null && params.subtotal >= method.freeShippingThreshold;
    const live = method.type === "CARRIER_BRANCH" ? envia.branch : envia.home;
    if (live) return { available: true, cost: free ? 0 : Math.round(live.totalPrice), zoneName: "Andreani" };

    const zone = envia.stateCode ? andreaniZoneFor({ postalCode: envia.postalCode, stateCode: envia.stateCode }) : null;
    if (zone) {
      const price = andreaniFallbackPrice({
        service: method.type === "CARRIER_BRANCH" ? "BRANCH" : "HOME",
        zone,
        weightGrams: envia.weightGrams,
      });
      if (price === null) return { available: false, reason: "too_heavy" };
      return { available: true, cost: free ? 0 : price, zoneName: "Andreani (tarifario)" };
    }
  }
  return quoteShipping(method, params);
}
