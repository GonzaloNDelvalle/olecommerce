import { findCityIdByZipcode, getZipnovaConfig, quoteZipnova, type ZipnovaItem, type ZipnovaQuoteOption } from "@/lib/zipnova";
import { parsePostalCode, quoteShipping, type QuotableShippingRule, type ShippingQuote } from "@/modules/orders/shipping-rates";

/** Servicio de Zipnova que usa la tienda: entrega a domicilio. */
export const ZIPNOVA_HOME_SERVICE = "standard_delivery";

/** Medidas que se asumen para una prenda sin medidas cargadas (cm). */
const DEFAULT_ITEM_CM = { length: 30, width: 25, height: 5 } as const;
const DEFAULT_ITEM_GRAMS = 500;

export interface ShippableLine {
  productName: string;
  quantity: number;
  weightGrams: number;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
}

/** Una unidad por prenda: Zipnova las empaqueta solo (`type_packaging: dynamic`). */
export function buildZipnovaItems(lines: ShippableLine[]): ZipnovaItem[] {
  const items: ZipnovaItem[] = [];
  for (const line of lines) {
    for (let i = 0; i < line.quantity; i++) {
      items.push({
        weightGrams: Math.min(10_000_000, Math.max(10, Math.round(line.weightGrams > 0 ? line.weightGrams : DEFAULT_ITEM_GRAMS))),
        lengthCm: Math.max(1, Math.round(line.lengthCm ?? DEFAULT_ITEM_CM.length)),
        widthCm: Math.max(1, Math.round(line.widthCm ?? DEFAULT_ITEM_CM.width)),
        heightCm: Math.max(1, Math.round(line.heightCm ?? DEFAULT_ITEM_CM.height)),
        description: line.productName,
      });
    }
  }
  return items;
}

/** La opción a domicilio más barata de las que se pueden contratar. */
export function pickCheapestHomeDelivery(options: ZipnovaQuoteOption[]): ZipnovaQuoteOption | null {
  const candidates = options.filter((o) => o.selectable && o.serviceCode === ZIPNOVA_HOME_SERVICE && o.price > 0);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, o) => (o.price < best.price ? o : best));
}

/**
 * Cotiza en vivo la entrega a domicilio. Devuelve `null` si Zipnova no está
 * configurada, no conoce el CP, no hay opciones o falla: el llamador usa
 * entonces la tarifa manual del método.
 */
export async function quoteZipnovaHome(params: {
  postalCode: string | null | undefined;
  items: ZipnovaItem[];
  declaredValue: number;
}): Promise<ZipnovaQuoteOption | null> {
  const config = getZipnovaConfig();
  const code = parsePostalCode(params.postalCode);
  if (!config || code === null || params.items.length === 0) return null;
  try {
    const cityId = await findCityIdByZipcode(config, String(code));
    if (cityId === null) return null;
    const options = await quoteZipnova(config, {
      cityId,
      zipcode: String(code),
      declaredValue: params.declaredValue,
      items: params.items,
    });
    return pickCheapestHomeDelivery(options);
  } catch (error) {
    console.error("[zipnova] No se pudo cotizar:", error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Costo final de un método de envío. Con Zipnova: lo que cotiza el transporte
 * (completo para la clienta), o gratis si el subtotal llega al envío gratis.
 * Sin cotización de Zipnova (o método manual): tarifa manual del método.
 */
export function quoteMethod(
  method: QuotableShippingRule & { provider: "MANUAL" | "ZIPNOVA" },
  params: { postalCode: string | null | undefined; weightGrams: number; subtotal: number },
  zipnova: ZipnovaQuoteOption | null,
): ShippingQuote {
  if (method.provider === "ZIPNOVA" && zipnova) {
    const free = method.freeShippingThreshold !== null && params.subtotal >= method.freeShippingThreshold;
    return { available: true, cost: free ? 0 : Math.round(zipnova.price), zoneName: zipnova.carrierName };
  }
  return quoteShipping(method, params);
}
