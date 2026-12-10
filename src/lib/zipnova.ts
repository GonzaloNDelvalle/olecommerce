/**
 * Cliente mínimo de la API v2 de Zipnova Envíos (solo servidor).
 * Docs: https://docs.zipnova.com/envios/
 *
 * Autenticación HTTP Basic: API Token como usuario y API Secret como clave.
 * Las funciones lanzan `ZipnovaError`; quien las usa decide el respaldo (en el
 * checkout se cae a la tarifa manual del método).
 */

const BASE_URL = "https://api.zipnova.com.ar/v2";
const TIMEOUT_MS = 8000;
const SOURCE = "olecommerce";

export class ZipnovaError extends Error {}

export interface ZipnovaConfig {
  token: string;
  secret: string;
  accountId: number;
  originId: number;
}

export function getZipnovaConfig(): ZipnovaConfig | null {
  const token = process.env.ZIPNOVA_API_TOKEN?.trim();
  const secret = process.env.ZIPNOVA_API_SECRET?.trim();
  const accountId = Number(process.env.ZIPNOVA_ACCOUNT_ID);
  const originId = Number(process.env.ZIPNOVA_ORIGIN_ID);
  if (!token || !secret || !Number.isInteger(accountId) || !Number.isInteger(originId)) return null;
  return { token, secret, accountId, originId };
}

/** Arma un mensaje legible a partir de la respuesta de error de Zipnova (sin datos sensibles). */
export function zipnovaErrorMessage(data: unknown, status: number): string {
  if (data && typeof data === "object") {
    const body = data as { message?: unknown; errors?: Record<string, unknown> };
    const details = body.errors
      ? Object.values(body.errors)
          .flat()
          .filter((v): v is string => typeof v === "string")
          .slice(0, 3)
          .join(" ")
      : "";
    const message = typeof body.message === "string" ? body.message : "";
    const text = [message, details].filter(Boolean).join(" ");
    if (text) return `Zipnova (${status}): ${text}`;
  }
  return `Zipnova respondió con error ${status}.`;
}

async function zipnovaFetch<T>(
  config: ZipnovaConfig,
  path: string,
  init?: { method: "POST"; body: unknown },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(init ? { "Content-Type": "application/json" } : {}),
        Authorization: `Basic ${Buffer.from(`${config.token}:${config.secret}`).toString("base64")}`,
      },
      body: init ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new ZipnovaError("No se pudo conectar con Zipnova.");
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // respuesta no JSON: se informa abajo
  }
  if (!response.ok) throw new ZipnovaError(zipnovaErrorMessage(data, response.status));
  return data as T;
}

// ---------- Cotización ----------

export interface ZipnovaItem {
  weightGrams: number;
  heightCm: number;
  widthCm: number;
  lengthCm: number;
  description: string;
}

export interface ZipnovaQuoteOption {
  carrierId: number;
  carrierName: string;
  serviceCode: string;
  logisticType: string;
  /** Lo que paga la compradora, con IVA. */
  price: number;
  estimatedDelivery: string | null;
  selectable: boolean;
}

interface RawQuoteResult {
  selectable: boolean;
  logistic_type: string;
  carrier: { id: number; name: string };
  service_type: { code: string };
  delivery_time?: { estimated_delivery?: string | null };
  amounts: { price_incl_tax: number };
}

function itemsPayload(items: ZipnovaItem[]) {
  return items.map((item) => ({
    weight: item.weightGrams,
    height: item.heightCm,
    width: item.widthCm,
    length: item.lengthCm,
    description: item.description.slice(0, 60),
    classification_id: "1",
  }));
}

/** Primer id de ciudad de Zipnova para un CP (los precios son los mismos dentro del CP). */
export async function findCityIdByZipcode(config: ZipnovaConfig, zipcode: string): Promise<number | null> {
  const data = await zipnovaFetch<{ data?: { id: number }[] }>(
    config,
    `/cities?zipcode=${encodeURIComponent(zipcode)}`,
  );
  return data.data?.[0]?.id ?? null;
}

export async function quoteZipnova(
  config: ZipnovaConfig,
  params: { cityId: number; zipcode: string; declaredValue: number; items: ZipnovaItem[] },
): Promise<ZipnovaQuoteOption[]> {
  const data = await zipnovaFetch<{ all_results?: RawQuoteResult[] }>(config, "/shipments/quote", {
    method: "POST",
    body: {
      account_id: config.accountId,
      origin_id: config.originId,
      source: SOURCE,
      declared_value: Math.round(params.declaredValue),
      items: itemsPayload(params.items),
      destination: { id: params.cityId, zipcode: params.zipcode },
    },
  });

  return (data.all_results ?? []).map((r) => ({
    carrierId: r.carrier.id,
    carrierName: r.carrier.name,
    serviceCode: r.service_type.code,
    logisticType: r.logistic_type,
    price: r.amounts.price_incl_tax,
    estimatedDelivery: r.delivery_time?.estimated_delivery ?? null,
    selectable: r.selectable,
  }));
}

// ---------- Creación de envío ----------

export interface ZipnovaShipmentInput {
  externalId: string;
  option: Pick<ZipnovaQuoteOption, "carrierId" | "serviceCode" | "logisticType">;
  declaredValue: number;
  items: ZipnovaItem[];
  destination: {
    name: string;
    document: string;
    email: string;
    phone: string;
    street: string;
    streetNumber: string;
    streetExtras: string | null;
    cityId: number;
    zipcode: string;
  };
}

export interface ZipnovaShipment {
  id: number;
  carrierName: string | null;
  trackingId: string | null;
}

export async function createZipnovaShipment(
  config: ZipnovaConfig,
  input: ZipnovaShipmentInput,
): Promise<ZipnovaShipment> {
  const d = input.destination;
  const data = await zipnovaFetch<{
    id: number;
    carrier?: { name?: string } | null;
    carrier_tracking_id?: string | null;
    delivery_id?: string | null;
  }>(config, "/shipments", {
    method: "POST",
    body: {
      account_id: config.accountId,
      origin_id: String(config.originId),
      source: SOURCE,
      external_id: input.externalId,
      prevent_duplicates: true,
      service_type: input.option.serviceCode,
      logistic_type: input.option.logisticType,
      carrier_id: input.option.carrierId,
      declared_value: Math.round(input.declaredValue),
      type_packaging: "dynamic",
      items: itemsPayload(input.items),
      destination: {
        name: d.name,
        document: d.document,
        email: d.email,
        phone: d.phone,
        street: d.street,
        street_number: d.streetNumber,
        street_extras: d.streetExtras,
        id: d.cityId,
        zipcode: d.zipcode,
      },
    },
  });

  return {
    id: data.id,
    carrierName: data.carrier?.name ?? null,
    trackingId: data.carrier_tracking_id ?? data.delivery_id ?? null,
  };
}
