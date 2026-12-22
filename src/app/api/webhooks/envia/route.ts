import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  classifyEnviaStatus,
  enviaTimestampMs,
  parseEnviaTrackingEvent,
  verifyEnviaWebhook,
  type EnviaTrackingEvent,
} from "@/lib/envia-webhook";
import { readCappedBody } from "@/lib/read-capped-body";
import { sendAdminAlertEmail, sendOrderDeliveredEmail, sendOrderShippedEmail } from "@/lib/email";
import { planTrackingUpdate, type TrackingPlan } from "@/modules/shipping/envia-tracking";
import { describeShippingStatus } from "@/modules/shipping/shipping-status";

/** Los webhooks de Envia traen cuerpos chicos: cualquier cosa más grande se descarta. */
const MAX_BODY_BYTES = 64 * 1024;
/** Si la orden cambia entre la lectura y la escritura, se vuelve a intentar una vez. */
const APPLY_ATTEMPTS = 2;

function ok(body: Record<string, unknown> = { received: true }): Response {
  return Response.json(body, { status: 200 });
}

/** Clave de deduplicación derivada de la firma: cubre timestamp, evento y cuerpo (el id del header no está firmado). */
function dedupeKey(signature: string): string {
  return `sig:${createHash("sha256").update(signature).digest("hex")}`;
}

/**
 * Seguimiento de Andreani vía Envia (webhook `simpleTracking`). Verifica la firma,
 * descarta duplicados, guarda el último estado y, según corresponda, pasa la
 * orden a SHIPPED / DELIVERED y avisa a la clienta.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const secret = process.env.ENVIA_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error("[Envia Webhook] Falta ENVIA_WEBHOOK_SECRET: se rechaza el aviso.");
    return Response.json({ error: "not configured" }, { status: 503 });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) return Response.json({ error: "too large" }, { status: 413 });
  const rawBody = await readCappedBody(request, MAX_BODY_BYTES);
  if (rawBody === null) return Response.json({ error: "too large" }, { status: 413 });

  const event = request.headers.get("x-webhook-event");
  const timestamp = request.headers.get("x-webhook-timestamp");
  const signature = request.headers.get("x-webhook-signature");
  if (!signature || !verifyEnviaWebhook({ secret, rawBody, event, timestamp, signature })) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return ok({ ignored: "invalid json" });
  }
  const tracking = parseEnviaTrackingEvent(payload);
  if (!tracking) return ok({ ignored: event ?? "unknown event" });

  // Envia reintenta hasta 8 veces: la misma entrega firmada se procesa una sola vez
  const key = dedupeKey(signature);
  try {
    await db.shippingWebhookEvent.create({ data: { id: key } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return ok({ duplicate: true });
    throw error;
  }

  try {
    return await applyTrackingEvent(tracking, new Date(enviaTimestampMs(timestamp) ?? Date.now()));
  } catch (error) {
    // Se libera la clave para que el reintento de Envia vuelva a procesarlo
    await db.shippingWebhookEvent.delete({ where: { id: key } }).catch(() => undefined);
    console.error("[Envia Webhook] Error al procesar:", error instanceof Error ? error.message : error);
    return Response.json({ error: "processing failed" }, { status: 500 });
  }
}

async function applyTrackingEvent(tracking: EnviaTrackingEvent, sentAt: Date): Promise<Response> {
  for (let attempt = 1; attempt <= APPLY_ATTEMPTS; attempt += 1) {
    const order = await db.order.findFirst({
      where: { trackingCode: tracking.trackingNumber, enviaShipmentId: { not: null } },
      select: { id: true, orderNumber: true, status: true, shippingStatus: true, shippingStatusAt: true },
    });
    if (!order) {
      console.warn(`[Envia Webhook] Sin orden para el seguimiento ${tracking.trackingNumber}.`);
      return ok({ ignored: "unknown tracking" });
    }
    // Un aviso viejo que llega tarde no pisa un estado más nuevo
    if (order.shippingStatusAt && order.shippingStatusAt > sentAt) return ok({ ignored: "stale event" });

    const plan = planTrackingUpdate(order.status, classifyEnviaStatus(tracking.status));
    // Condicionado al estado leído: dos avisos simultáneos no mandan dos mails
    const updated = await db.order.updateMany({
      where: { id: order.id, status: order.status, shippingStatusAt: order.shippingStatusAt },
      data: {
        shippingStatus: tracking.status.slice(0, 60),
        shippingStatusAt: sentAt,
        ...(plan.nextStatus ? { status: plan.nextStatus } : {}),
        ...(plan.nextStatus === "SHIPPED" ? { shippedAt: sentAt } : {}),
      },
    });
    if (updated.count === 0) continue;

    const isRepeatedStatus = order.shippingStatus === tracking.status;
    await notify(plan, { ...order, isRepeatedStatus }, tracking);
    return ok();
  }

  throw new Error(`La orden del seguimiento ${tracking.trackingNumber} cambió durante el aviso.`);
}

async function notify(
  plan: TrackingPlan,
  order: { id: string; orderNumber: number; isRepeatedStatus: boolean },
  tracking: EnviaTrackingEvent,
): Promise<void> {
  if (plan.notify === "admin") {
    if (order.isRepeatedStatus) return;
    await sendAdminAlertEmail(`Problema con el envío de la orden #${order.orderNumber}`, [
      `Andreani informó: ${describeShippingStatus(tracking.status)} (${tracking.status})`,
      tracking.description ? `Detalle: ${tracking.description}` : "Sin detalle",
      `Seguimiento: ${tracking.trackingNumber}`,
    ]);
    return;
  }
  if (!plan.notify) return;

  const sent = plan.notify === "shipped" ? await sendOrderShippedEmail(order.id) : await sendOrderDeliveredEmail(order.id);
  if (!sent.success) {
    // La orden ya cambió de estado: el reintento de Envia no volvería a mandar el mail
    await sendAdminAlertEmail(`No se pudo avisar a la clienta — orden #${order.orderNumber}`, [
      `Falló el email de "${plan.notify === "shipped" ? "en viaje" : "entregado"}".`,
      `Seguimiento: ${tracking.trackingNumber}. Avisale por WhatsApp o reenviá desde el admin.`,
    ]);
  }
}
