import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Webhooks firmados de Envia (tipo `simpleTracking`, evento `tracking.simple`).
 * Firma: `X-Webhook-Signature: v1=<hex>` = HMAC-SHA256 de
 * `<X-Webhook-Timestamp>.<X-Webhook-Event>.<cuerpo crudo>`, con el signing
 * secret de 64 caracteres usado como texto. Docs: https://docs.envia.com/docs/webhooks
 */

/** Envia reintenta durante ~4 min; se acepta hasta 15 min de antigüedad. */
const MAX_AGE_MS = 15 * 60 * 1000;

/** Momento del envío en ms. La doc dice milisegundos; si llegan segundos, se convierten. */
export function enviaTimestampMs(timestamp: string | null): number | null {
  const raw = Number(timestamp);
  if (!timestamp || !Number.isFinite(raw) || raw <= 0) return null;
  return raw < 1e12 ? raw * 1000 : raw;
}

export function verifyEnviaWebhook(params: {
  secret: string;
  rawBody: string;
  event: string | null;
  timestamp: string | null;
  signature: string | null;
  now?: number;
}): boolean {
  const { secret, rawBody, event, timestamp, signature } = params;
  if (!secret || !event || !timestamp || !signature?.startsWith("v1=")) return false;

  // La firma usa el texto crudo del timestamp; la antigüedad, su valor en ms
  const sentAt = enviaTimestampMs(timestamp);
  const now = params.now ?? Date.now();
  if (sentAt === null || Math.abs(now - sentAt) > MAX_AGE_MS) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${event}.${rawBody}`).digest();
  const received = Buffer.from(signature.slice(3), "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

const trackingEventSchema = z.object({
  type: z.literal("tracking.simple"),
  data: z.object({
    trackingNumber: z.string().min(1).max(100),
    status: z.string().min(1).max(60),
    status_description: z.string().max(500).nullish(),
    location: z.string().max(200).nullish(),
  }),
});

export interface EnviaTrackingEvent {
  trackingNumber: string;
  status: string;
  description: string | null;
  location: string | null;
}

export function parseEnviaTrackingEvent(payload: unknown): EnviaTrackingEvent | null {
  const parsed = trackingEventSchema.safeParse(payload);
  if (!parsed.success) return null;
  return {
    trackingNumber: parsed.data.data.trackingNumber,
    status: parsed.data.data.status,
    description: parsed.data.data.status_description ?? null,
    location: parsed.data.data.location ?? null,
  };
}

export type EnviaStatusClass = "IN_TRANSIT" | "DELIVERED" | "PROBLEM" | "INFO";

const IN_TRANSIT = new Set(["Shipped", "Picked Up", "Out for Delivery", "Pickup at Office", "Partially Shipped", "Redirected"]);
const DELIVERED = new Set(["Delivered", "Partially Delivered"]);
const PROBLEM = new Set([
  "Canceled",
  "Lost",
  "Returned",
  "Delivered at Origin",
  "Damaged",
  "Return problem",
  "Address error",
  "Undeliverable",
  "Rejected",
]);

/** Qué hacer con un estado del catálogo de Envia (los desconocidos solo se registran). */
export function classifyEnviaStatus(status: string): EnviaStatusClass {
  if (DELIVERED.has(status)) return "DELIVERED";
  if (IN_TRANSIT.has(status)) return "IN_TRANSIT";
  if (PROBLEM.has(status)) return "PROBLEM";
  return "INFO";
}
