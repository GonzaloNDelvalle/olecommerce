import { Payment } from "mercadopago";
import { OrderStatus, PaymentProvider } from "@prisma/client";
import { db } from "@/lib/db";
import { getMercadoPagoConfig } from "@/lib/mercadopago";
import { syncMercadoPagoPayment } from "@/modules/orders/mercadopago-payment-sync";
import { pickPaymentToReconcile } from "@/modules/orders/payment-reconciliation-pick";
import { MP_CHECKOUT_TTL_HOURS } from "@/modules/orders/order-expiration";

/** Tope por corrida: cada orden son dos consultas a Mercado Pago. */
const MAX_ORDERS_PER_RUN = 50;

export interface ReconcileResult {
  /** Órdenes consultadas en Mercado Pago. */
  checked: number;
  /** Números de orden que quedaron pagadas gracias a la conciliación. */
  paid: number[];
  /**
   * Órdenes que no se pudieron consultar: el cron NO las vence en esta corrida,
   * para no cancelar una orden pagada por una caída de Mercado Pago.
   */
  skippedOrderIds: string[];
  failed: { orderNumber: number; error: string }[];
}

/**
 * Conciliación de pagos de Mercado Pago (F3-06).
 *
 * Antes de vencer las órdenes de Mercado Pago, busca en la API los pagos de
 * cada orden PENDING cuyo link ya venció. Si el webhook nunca llegó (URL mal
 * configurada, caída), el pago se aplica con la misma lógica del webhook:
 * una orden pagada se acredita en lugar de cancelarse, y un pago en efectivo
 * pendiente extiende la reserva hasta el vencimiento del cupón.
 */
export async function reconcileMercadoPagoOrders(): Promise<ReconcileResult> {
  const result: ReconcileResult = {
    checked: 0,
    paid: [],
    skippedOrderIds: [],
    failed: [],
  };

  if (!process.env.MP_ACCESS_TOKEN?.trim()) {
    console.warn("[MP Conciliación] Sin MP_ACCESS_TOKEN: se omite la conciliación.");
    return result;
  }

  const orders = await db.order.findMany({
    where: {
      status: OrderStatus.PENDING,
      createdAt: { lt: new Date(Date.now() - MP_CHECKOUT_TTL_HOURS * 3600_000) },
      payment: { provider: PaymentProvider.MERCADOPAGO },
    },
    select: { id: true, orderNumber: true },
    orderBy: { createdAt: "asc" },
    take: MAX_ORDERS_PER_RUN,
  });
  if (orders.length === 0) return result;

  const paymentClient = new Payment(getMercadoPagoConfig());

  for (const order of orders) {
    result.checked++;
    try {
      const search = await paymentClient.search({
        options: {
          external_reference: order.id,
          sort: "date_created",
          criteria: "desc",
          limit: 30,
        },
      });

      const paymentId = pickPaymentToReconcile(search.results ?? []);
      if (!paymentId) continue; // La clienta nunca intentó pagar

      // La búsqueda trae un resumen: se pide el pago completo, como el webhook
      const mpPayment = await paymentClient.get({ id: paymentId });
      if (mpPayment.external_reference !== order.id) continue;

      const outcome = await syncMercadoPagoPayment(mpPayment);
      if (outcome === "paid") {
        result.paid.push(order.orderNumber);
        console.log(
          `[MP Conciliación] Orden #${order.orderNumber} acreditada: el webhook del pago ${paymentId} no había llegado.`
        );
      }
    } catch (error) {
      result.skippedOrderIds.push(order.id);
      result.failed.push({
        orderNumber: order.orderNumber,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return result;
}
