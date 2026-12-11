import { after } from "next/server";
import type { Payment } from "mercadopago";
import { db } from "@/lib/db";
import { sendAdminAlertEmail, sendPaymentApprovedEmail } from "@/lib/email";
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import {
  commitReservedStock,
  takeAvailableStock,
} from "@/modules/orders/inventory";
import { revalidateStockForVariants } from "@/lib/cache-tags";
import { mapMercadoPagoStatus } from "@/modules/orders/mercadopago-status";
import { paymentSnapshot } from "@/modules/orders/mercadopago-payment-snapshot";
import { enqueueOrderEvent, kickOutbox } from "@/modules/connector/outbox";

/** Pago completo tal como lo devuelve `Payment.get` del SDK. */
export type MercadoPagoPayment = Awaited<ReturnType<Payment["get"]>>;

const FULFILLED_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: { items: true; payment: true };
}>;

type SyncOutcome =
  | { kind: "noop" }
  | { kind: "unknown-order" }
  | { kind: "paid"; order: OrderWithRelations }
  | { kind: "reversal"; order: OrderWithRelations }
  | { kind: "duplicate-payment"; order: OrderWithRelations }
  | {
      kind: "amount-mismatch";
      order: OrderWithRelations;
      paidAmount: number;
      expectedAmount: number;
    };

export type PaymentSyncResult =
  | SyncOutcome["kind"]
  | "no-reference"
  | "approved-without-stock";

class OutOfStockForLatePaymentError extends Error {
  constructor(
    readonly orderNumber: number,
    readonly sku: string
  ) {
    super(`Sin stock para reactivar la orden #${orderNumber} (${sku})`);
  }
}

/**
 * Aplica a la orden el estado real de un pago de Mercado Pago: lo usan el
 * webhook y la conciliación del cron, así ambos acreditan con las mismas reglas.
 *
 * - Pago aprobado: valida monto y moneda, pasa la orden a PAID y confirma el
 *   stock (o lo vuelve a tomar si la orden había vencido).
 * - Pago no aprobado: lo registra sin cancelar la orden.
 * - Reintegros, contracargos, pagos duplicados y montos distintos: avisan por email.
 *
 * Idempotente: la orden se "reclama" con un UPDATE condicionado a su estado.
 * Los emails salen con `after`, después de responder.
 */
export async function syncMercadoPagoPayment(
  mpPayment: MercadoPagoPayment
): Promise<PaymentSyncResult> {
  const orderId = mpPayment.external_reference;
  if (!orderId) {
    console.warn(
      `[MP Sync] El pago ${mpPayment.id} no posee external_reference asociado a una Order.`
    );
    return "no-reference";
  }

  const mappedPaymentStatus = mapMercadoPagoStatus(mpPayment.status);
  const mpPaymentId = String(mpPayment.id);

  const paymentData = {
    provider: PaymentProvider.MERCADOPAGO,
    paymentId: mpPaymentId,
    merchantOrderId: mpPayment.order?.id ? String(mpPayment.order.id) : null,
    status: mappedPaymentStatus,
    paymentMethod: mpPayment.payment_method_id ?? null,
    paymentType: mpPayment.payment_type_id ?? null,
    installments: mpPayment.installments ?? 1,
    statusDetail: mpPayment.status_detail ?? null,
    // Solo un resumen: sin datos de la compradora ni de la tarjeta (F3-08)
    rawWebhookData: paymentSnapshot(mpPayment),
  };

  let outcome: SyncOutcome;
  try {
    outcome = await db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payment: true },
      });

      if (!order) {
        return { kind: "unknown-order" } as const;
      }

      const upsertPayment = (
        extra: { paidAt?: Date; statusDetail?: string } = {}
      ) =>
        tx.payment.upsert({
          where: { orderId: order.id },
          update: { ...paymentData, ...extra },
          create: {
            orderId: order.id,
            transactionAmount:
              mpPayment.transaction_amount ?? Number(order.totalAmount),
            ...paymentData,
            ...extra,
          },
        });

      // A) La orden ya está pagada / en logística
      if (FULFILLED_STATUSES.includes(order.status)) {
        if (order.payment?.paymentId === mpPaymentId) {
          // Mismo pago: registrar cambios posteriores (reintegro, contracargo, mediación)
          await upsertPayment();
          if (
            mappedPaymentStatus === PaymentStatus.REFUNDED ||
            mappedPaymentStatus === PaymentStatus.CHARGED_BACK
          ) {
            // Aviso al sistema de gestión (un solo evento por orden y motivo, aunque MP repita la notificación)
            const refunded = Number(mpPayment.transaction_amount_refunded ?? mpPayment.transaction_amount ?? order.totalAmount);
            await enqueueOrderEvent(tx, "order.refunded", order.id, {
              seed: mappedPaymentStatus,
              refund: {
                amount: refunded.toFixed(2),
                reason: mappedPaymentStatus === PaymentStatus.CHARGED_BACK ? "CHARGEBACK" : "REFUND",
              },
            });
            return { kind: "reversal", order } as const;
          }
          return { kind: "noop" } as const;
        }
        if (mappedPaymentStatus === PaymentStatus.APPROVED) {
          // Un segundo pago aprobado para una orden ya pagada: hay que reintegrarlo
          return { kind: "duplicate-payment", order } as const;
        }
        return { kind: "noop" } as const;
      }

      // B) Orden PENDING o CANCELLED con un pago no aprobado
      if (mappedPaymentStatus !== PaymentStatus.APPROVED) {
        // Un rechazo NO cancela la orden: en Checkout Pro la clienta puede
        // reintentar con otro medio sobre la misma preferencia. Si nunca paga,
        // el cron /api/cron/expire-orders la vence y libera la reserva.
        if (order.status === OrderStatus.PENDING) {
          await upsertPayment();
        }
        return { kind: "noop" } as const;
      }

      // C) Pago aprobado: validar monto y moneda antes de acreditar
      const paidAmount = Number(mpPayment.transaction_amount ?? 0);
      const expectedAmount = Number(order.totalAmount);
      const currencyOk =
        !mpPayment.currency_id || mpPayment.currency_id === "ARS";
      if (!currencyOk || paidAmount + 0.01 < expectedAmount) {
        await upsertPayment({ statusDetail: "amount_mismatch_review" });
        return {
          kind: "amount-mismatch",
          order,
          paidAmount,
          expectedAmount,
        } as const;
      }

      const previousStatus = order.status;
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: previousStatus },
        data: { status: OrderStatus.PAID },
      });
      if (claimed.count === 0) {
        // Otra notificación concurrente ya la procesó
        return { kind: "noop" } as const;
      }

      if (previousStatus === OrderStatus.PENDING) {
        await commitReservedStock(tx, order.items);
      } else {
        // La orden había vencido y liberado su reserva: volver a tomar stock
        for (const item of order.items) {
          const taken = await takeAvailableStock(
            tx,
            item.variantId,
            item.quantity
          );
          if (!taken) {
            throw new OutOfStockForLatePaymentError(
              order.orderNumber,
              item.variantSku
            );
          }
        }
      }

      await upsertPayment({ paidAt: new Date() });
      // Aviso al sistema de gestión, en la misma transacción que el cambio de la orden
      await enqueueOrderEvent(tx, "order.paid", order.id);
      return { kind: "paid", order } as const;
    });
  } catch (error) {
    if (!(error instanceof OutOfStockForLatePaymentError)) throw error;

    // Se cobró una orden vencida pero ya no hay stock: registrar el pago para
    // conciliación (la orden queda CANCELLED) y alertar para reintegrar.
    await db.payment.update({
      where: { orderId },
      data: { ...paymentData, statusDetail: "approved_without_stock" },
    });
    // El sistema de gestión se entera para revisarlo (no crea venta)
    await db.$transaction((tx) => enqueueOrderEvent(tx, "order.paid_without_stock", orderId)).catch((e) =>
      console.error("[connector] no se pudo anotar paid_without_stock", e)
    );
    kickOutbox();
    after(() =>
      sendAdminAlertEmail(
        `Pago aprobado sin stock — Orden #${error.orderNumber}`,
        [
          `Mercado Pago aprobó el pago ${mpPaymentId} de una orden que ya estaba vencida o cancelada.`,
          `No hay stock suficiente de ${error.sku} para reactivarla.`,
          "Acción: contactar a la clienta y reintegrar el pago desde Mercado Pago, o reponer stock y acreditar manualmente desde el panel.",
        ]
      )
    );
    return "approved-without-stock";
  }

  switch (outcome.kind) {
    case "paid": {
      kickOutbox();
      await revalidateStockForVariants(
        outcome.order.items.map((item) => item.variantId)
      );
      // Email "Pago Acreditado": solo la notificación que efectivamente pasó la orden a PAID.
      const paidOrderNumber = outcome.order.orderNumber;
      after(async () => {
        const emailResult = await sendPaymentApprovedEmail(orderId);
        console.log(
          `✅ [MP Sync] Orden #${paidOrderNumber} acreditada (PAID). Email:`,
          emailResult.success ? "enviado" : `falló (${emailResult.error})`
        );
      });
      break;
    }
    case "amount-mismatch":
      after(() =>
        sendAdminAlertEmail(
          `Monto de pago no coincide — Orden #${outcome.order.orderNumber}`,
          [
            `Pago MP ${mpPaymentId}: cobrado ${outcome.paidAmount} ${mpPayment.currency_id ?? ""}, esperado ${outcome.expectedAmount} ARS.`,
            "La orden NO se marcó como pagada. Revisar en Mercado Pago antes de despachar.",
          ]
        )
      );
      break;
    case "reversal":
      kickOutbox();
      after(() =>
        sendAdminAlertEmail(
          `${mappedPaymentStatus === PaymentStatus.REFUNDED ? "Reintegro" : "Contracargo"} — Orden #${outcome.order.orderNumber}`,
          [
            `El pago MP ${mpPaymentId} pasó a ${mpPayment.status} (${mpPayment.status_detail ?? "sin detalle"}).`,
            `Estado actual de la orden: ${outcome.order.status}. Si todavía no se despachó, frená el envío.`,
          ]
        )
      );
      break;
    case "duplicate-payment":
      after(() =>
        sendAdminAlertEmail(
          `Pago duplicado — Orden #${outcome.order.orderNumber}`,
          [
            `Llegó un segundo pago aprobado (MP ${mpPaymentId}) para una orden ya pagada con el pago ${outcome.order.payment?.paymentId ?? "desconocido"}.`,
            "Acción: reintegrar el pago duplicado desde Mercado Pago.",
          ]
        )
      );
      break;
    case "unknown-order":
      console.warn(
        `[MP Sync] El pago ${mpPaymentId} referencia una orden inexistente (${orderId}). Se ignora.`
      );
      break;
    case "noop":
      break;
  }

  return outcome.kind;
}
