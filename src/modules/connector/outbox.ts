import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CONNECTOR_API, connectorEnabled, connectorSecret, connectorSystemUrl } from "./config";
import { orderPayload } from "./feed";
import { GIVE_UP_MS, backoffMinutes, signatureOf, uuidFrom } from "./signing";

type Tx = Prisma.TransactionClient;
export type OrderEventType = "order.paid" | "order.refunded" | "order.paid_without_stock";

/**
 * Anota un evento para el sistema de gestión. Se llama DENTRO de la transacción que cambia la orden,
 * así el evento nace y se confirma junto con el cambio. El id es determinista por (tipo, orden, motivo):
 * si el aviso se repite (p. ej. un webhook duplicado) no se duplica el evento.
 */
export async function enqueueOrderEvent(
  tx: Tx,
  type: OrderEventType,
  orderId: string,
  extra?: { refund?: { amount: string; reason: "REFUND" | "CHARGEBACK" }; seed?: string }
): Promise<boolean> {
  if (!connectorEnabled()) return false;
  const order = await orderPayload(tx, orderId);
  if (!order) return false;
  const payload =
    type === "order.refunded"
      ? { type, occurredAt: new Date().toISOString(), order: { id: order.id, number: order.number }, refund: extra?.refund ?? { amount: order.totalAmount, reason: "REFUND" } }
      : { type, occurredAt: new Date().toISOString(), order };
  const eventId = uuidFrom(`${type}:${orderId}:${extra?.seed ?? ""}`);
  await tx.connectorEvent.createMany({ data: [{ eventId, type, payload: payload as Prisma.InputJsonValue }], skipDuplicates: true });
  return true;
}

/** Despacha lo pendiente sin hacer esperar a la clienta (corre después de responder). */
export function kickOutbox() {
  if (!connectorEnabled()) return;
  try {
    after(async () => {
      await dispatchPending(20).catch((e) => console.error("[connector] dispatch", e));
    });
  } catch {
    // fuera de una solicitud (scripts, tests): lo toma el cron
  }
}

type Result = { sent: number; review: number; waiting: boolean; off: boolean };

/**
 * Envía los eventos pendientes en orden. Si el más viejo todavía espera su reintento o falla por un
 * problema temporal, se corta (un `order.refunded` no puede adelantarse a su `order.paid`).
 * Los 4xx no se reintentan: pasan a revisión y no bloquean a los demás.
 */
export async function dispatchPending(limit = 50): Promise<Result> {
  const secret = connectorSecret();
  const base = connectorSystemUrl();
  if (!connectorEnabled() || !secret || !base) return { sent: 0, review: 0, waiting: false, off: true };
  let sent = 0;
  let review = 0;

  for (let i = 0; i < limit; i++) {
    const head = await db.connectorEvent.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } });
    if (!head) break;
    if (head.nextAttemptAt.getTime() > Date.now()) return { sent, review, waiting: true, off: false };
    // Reserva el evento: dos despachos a la vez no lo envían dos veces
    const claimed = await db.connectorEvent.updateMany({
      where: { id: head.id, status: "PENDING", attempts: head.attempts },
      data: { attempts: head.attempts + 1, nextAttemptAt: new Date(Date.now() + 2 * 60_000) },
    });
    if (claimed.count === 0) continue;

    const raw = JSON.stringify(head.payload);
    const ts = Math.floor(Date.now() / 1000);
    let status = 0;
    let error: string | null = null;
    try {
      const res = await fetch(`${base}${CONNECTOR_API}/events`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-connector-timestamp": String(ts),
          "x-connector-event-id": head.eventId,
          "x-connector-signature": signatureOf(secret, ts, raw),
        },
        body: raw,
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      status = res.status;
      if (status !== 200) error = `HTTP ${status}: ${(await res.text()).slice(0, 300)}`;
    } catch (e) {
      error = `Sin respuesta (${e instanceof Error ? e.message : "error de red"})`;
    }

    if (status === 200) {
      await db.connectorEvent.update({ where: { id: head.id }, data: { status: "SENT", httpStatus: 200, sentAt: new Date(), lastError: null } });
      sent++;
    } else if (status >= 400 && status < 500) {
      await db.connectorEvent.update({ where: { id: head.id }, data: { status: "NEEDS_REVIEW", httpStatus: status, lastError: error } });
      review++;
    } else {
      const giveUp = Date.now() - head.createdAt.getTime() > GIVE_UP_MS;
      await db.connectorEvent.update({
        where: { id: head.id },
        data: giveUp
          ? { status: "FAILED", lastError: error, httpStatus: status || null }
          : { lastError: error, httpStatus: status || null, nextAttemptAt: new Date(Date.now() + backoffMinutes(head.attempts + 1) * 60_000) },
      });
      return { sent, review, waiting: true, off: false };
    }
  }
  return { sent, review, waiting: false, off: false };
}

