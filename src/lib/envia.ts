/**
 * Cliente mínimo de la API de Envia.com (solo servidor). Docs: https://docs.envia.com
 *
 * - Shipping API (cotizar, etiquetas, cancelar, rastrear): api-test.envia.com / api.envia.com
 * - Queries API (sucursales): queries.test.envia.com / queries.envia.com
 * - Geocodes (CP → provincia y localidad): geocodes.envia.com, público
 *
 * Autenticación: `Authorization: Bearer <token>`. El token de pruebas y el de
 * producción son distintos y cada uno funciona solo en su ambiente. Sin
 * `ENVIA_ENV=production` se usa siempre el sandbox.
 *
 * Las funciones lanzan `EnviaError`; quien las usa decide el respaldo.
 */

const TIMEOUT_MS = 8000;
const COUNTRY = "AR";
/** Transporte que usa la tienda. */
export const ENVIA_CARRIER = "andreani";

/**
 * `uncertain`: no se sabe si Envia procesó el pedido (corte, timeout, 5xx o
 * respuesta ilegible). En una compra de etiqueta significa "puede haberse cobrado".
 */
export class EnviaError extends Error {
  readonly uncertain: boolean;

  constructor(message: string, options: { uncertain?: boolean } = {}) {
    super(message);
    this.name = "EnviaError";
    this.uncertain = options.uncertain ?? false;
  }
}

/** Solo URLs https (los links de Envia se muestran en el admin como <a href>). */
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export interface EnviaAddress {
  name: string;
  company?: string;
  email: string;
  phone: string;
  street: string;
  number: string;
  reference: string | null;
  city: string;
  state: string;
  postalCode: string;
}

export interface EnviaConfig {
  token: string;
  shipBaseUrl: string;
  queriesBaseUrl: string;
  origin: EnviaAddress;
}

export function getEnviaConfig(): EnviaConfig | null {
  const token = process.env.ENVIA_API_TOKEN?.trim();
  if (!token) return null;
  const production = process.env.ENVIA_ENV?.trim().toLowerCase() === "production";
  const env = (name: string, fallback: string): string => process.env[name]?.trim() || fallback;

  return {
    token,
    shipBaseUrl: production ? "https://api.envia.com" : "https://api-test.envia.com",
    queriesBaseUrl: production ? "https://queries.envia.com" : "https://queries.test.envia.com",
    origin: {
      name: env("ENVIA_ORIGIN_NAME", "OL"),
      company: env("ENVIA_ORIGIN_COMPANY", "OL"),
      email: env("ENVIA_ORIGIN_EMAIL", ""),
      phone: env("ENVIA_ORIGIN_PHONE", ""),
      street: env("ENVIA_ORIGIN_STREET", "Leandro N. Alem"),
      number: env("ENVIA_ORIGIN_NUMBER", "657"),
      reference: env("ENVIA_ORIGIN_REFERENCE", "Local 2"),
      city: env("ENVIA_ORIGIN_CITY", "Monte Grande"),
      state: env("ENVIA_ORIGIN_STATE", "BA"),
      postalCode: env("ENVIA_ORIGIN_POSTAL_CODE", "1842"),
    },
  };
}

/** Mensaje legible a partir del error de Envia (sin datos sensibles). */
export function enviaErrorMessage(data: unknown, status: number): string {
  if (data && typeof data === "object") {
    const error = (data as { error?: { message?: unknown; description?: unknown } }).error;
    const text = [error?.message, error?.description].find((v): v is string => typeof v === "string" && v.length > 0);
    if (text) return `Envia (${status}): ${text}`;
  }
  return `Envia respondió con error ${status}.`;
}

async function enviaFetch<T>(url: string, init: { token?: string; body?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new EnviaError("No se pudo conectar con Envia.", { uncertain: true });
  }

  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Envia a veces responde HTML (incluso con 200) ante errores no controlados
    throw new EnviaError(`Envia respondió algo que no se pudo leer (${response.status}).`, { uncertain: true });
  }
  const meta = data && typeof data === "object" ? (data as { meta?: unknown }).meta : undefined;
  if (!response.ok || meta === "error") {
    throw new EnviaError(enviaErrorMessage(data, response.status), { uncertain: response.status >= 500 });
  }
  return data as T;
}

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

// ---------- Geocodes ----------

export interface GeocodedZipcode {
  stateCode: string;
  city: string;
}

/** CP argentino → provincia (código de Envia) y localidad. null si no existe. */
export async function geocodeZipcode(zipcode: string): Promise<GeocodedZipcode | null> {
  const data = await enviaFetch<{ locality?: string; state?: { code?: { "2digit"?: string } } }[]>(
    `https://geocodes.envia.com/zipcode/${COUNTRY}/${encodeURIComponent(zipcode)}`,
    {},
  );
  const first = Array.isArray(data) ? data[0] : undefined;
  const stateCode = first?.state?.code?.["2digit"];
  if (!first || !stateCode || !first.locality) return null;
  return { stateCode, city: first.locality };
}

// ---------- Paquete ----------

export interface EnviaBag {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

function packagesPayload(bag: EnviaBag, declaredValue: number) {
  return [
    {
      type: "box", // Envia no tiene "bolsa": se mandan las medidas reales de la bolsa
      content: "Indumentaria",
      amount: 1,
      declaredValue: Math.round(declaredValue),
      weight: Math.round(bag.weightGrams) / 1000,
      weightUnit: "KG",
      lengthUnit: "CM",
      dimensions: { length: bag.lengthCm, width: bag.widthCm, height: bag.heightCm },
    },
  ];
}

function addressPayload(address: EnviaAddress & { identificationNumber?: string | null; branchCode?: string | null }) {
  return {
    name: address.name,
    ...(address.company ? { company: address.company } : {}),
    email: address.email,
    phone: address.phone,
    street: address.street,
    number: address.number,
    ...(address.reference ? { reference: address.reference } : {}),
    city: address.city,
    state: address.state,
    country: COUNTRY,
    postalCode: address.postalCode,
    ...(address.identificationNumber ? { identificationNumber: address.identificationNumber } : {}),
    ...(address.branchCode ? { branchCode: address.branchCode } : {}),
  };
}

// ---------- Cotización ----------

export interface EnviaRate {
  carrier: string;
  service: string;
  serviceDescription: string;
  /** Precio final para la tienda, en ARS. */
  totalPrice: number;
  deliveryEstimate: string | null;
}

interface RawRate {
  carrier?: string;
  service?: string;
  serviceDescription?: string;
  totalPrice?: unknown;
  deliveryEstimate?: string | null;
}

/** Cotiza todos los servicios de Andreani para un destino. */
export async function rateEnvia(
  config: EnviaConfig,
  params: { destination: { postalCode: string; city: string; state: string }; bag: EnviaBag; declaredValue: number },
): Promise<EnviaRate[]> {
  const data = await enviaFetch<{ data?: RawRate[] }>(`${config.shipBaseUrl}/ship/rate/`, {
    token: config.token,
    body: {
      origin: addressPayload(config.origin),
      destination: {
        name: "Cliente",
        street: "-",
        number: "0",
        city: params.destination.city,
        state: params.destination.state,
        country: COUNTRY,
        postalCode: params.destination.postalCode,
      },
      packages: packagesPayload(params.bag, params.declaredValue),
      shipment: { carrier: ENVIA_CARRIER, type: 1 },
      settings: { currency: "ARS" },
    },
  });

  return (data.data ?? [])
    .filter((r): r is RawRate & { service: string } => typeof r.service === "string")
    .map((r) => ({
      carrier: r.carrier ?? ENVIA_CARRIER,
      service: r.service,
      serviceDescription: r.serviceDescription ?? r.service,
      totalPrice: toNumber(r.totalPrice),
      deliveryEstimate: r.deliveryEstimate ?? null,
    }));
}

// ---------- Sucursales ----------

export interface EnviaBranch {
  code: string;
  name: string;
  /** Dirección para mostrar ("Bv. Buenos Aires 311, Monte Grande"). */
  address: string;
  street: string;
  number: string;
  city: string;
  state: string;
  postalCode: string;
  distanceKm: number | null;
}

interface RawBranch {
  branch_code?: string;
  reference?: string;
  distance?: number;
  address?: { street?: string; number?: string; city?: string; state?: string; postalCode?: string; delivery?: boolean };
}

/** Sucursales de Andreani que entregan paquetes cerca de un CP (más cercanas primero). */
export async function listEnviaBranches(config: Pick<EnviaConfig, "queriesBaseUrl">, zipcode: string): Promise<EnviaBranch[]> {
  const data = await enviaFetch<RawBranch[]>(
    `${config.queriesBaseUrl}/branches/${ENVIA_CARRIER}/${COUNTRY}?zipcode=${encodeURIComponent(zipcode)}&type=2`,
    {},
  );
  if (!Array.isArray(data)) return [];
  return data
    .filter((b) => b.branch_code && b.address?.delivery === true)
    .map((b) => {
      const street = [b.address?.street, b.address?.number].filter(Boolean).join(" ");
      return {
        code: String(b.branch_code),
        name: b.reference ?? "Sucursal Andreani",
        address: [street, b.address?.city].filter(Boolean).join(", "),
        street: b.address?.street ?? "",
        number: b.address?.number || "S/N",
        city: b.address?.city ?? "",
        state: b.address?.state ?? "",
        postalCode: b.address?.postalCode ?? "",
        distanceKm: typeof b.distance === "number" ? b.distance : null,
      };
    });
}

// ---------- Etiqueta ----------

export interface EnviaLabelInput {
  orderReference: string;
  service: string;
  declaredValue: number;
  bag: EnviaBag;
  destination: EnviaAddress & { identificationNumber: string | null; branchCode: string | null };
}

export interface EnviaLabel {
  shipmentId: number;
  carrier: string;
  service: string;
  trackingNumber: string;
  trackUrl: string | null;
  labelUrl: string | null;
  totalPrice: number;
}

/**
 * Crea el envío y compra la etiqueta (descuenta saldo de Envia). No reintentar
 * a ciegas: si la llamada se corta, la etiqueta puede haberse creado igual.
 */
export async function generateEnviaLabel(config: EnviaConfig, input: EnviaLabelInput): Promise<EnviaLabel> {
  const data = await enviaFetch<{
    data?: {
      carrier?: string;
      service?: string;
      shipmentId?: number;
      trackingNumber?: string;
      trackUrl?: string;
      label?: string;
      totalPrice?: unknown;
    }[];
  }>(`${config.shipBaseUrl}/ship/generate/`, {
    token: config.token,
    body: {
      origin: addressPayload(config.origin),
      destination: addressPayload(input.destination),
      packages: packagesPayload(input.bag, input.declaredValue),
      shipment: { carrier: ENVIA_CARRIER, service: input.service, type: 1, orderReference: input.orderReference },
      settings: { printFormat: "PDF", printSize: "PAPER_4X6", currency: "ARS" },
    },
  });

  const label = data.data?.[0];
  if (!label?.trackingNumber || typeof label.shipmentId !== "number") {
    throw new EnviaError("Envia no devolvió el número de seguimiento.", { uncertain: true });
  }
  return {
    shipmentId: label.shipmentId,
    carrier: label.carrier ?? ENVIA_CARRIER,
    service: label.service ?? input.service,
    trackingNumber: label.trackingNumber,
    trackUrl: safeHttpsUrl(label.trackUrl),
    labelUrl: safeHttpsUrl(label.label),
    totalPrice: toNumber(label.totalPrice),
  };
}

/** Cancela una etiqueta no despachada (Envia devuelve el saldo). */
export async function cancelEnviaLabel(config: EnviaConfig, trackingNumber: string): Promise<void> {
  await enviaFetch(`${config.shipBaseUrl}/ship/cancel/`, {
    token: config.token,
    body: { carrier: ENVIA_CARRIER, trackingNumber },
  });
}
