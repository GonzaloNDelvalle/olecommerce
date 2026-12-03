import type { Prisma } from "@prisma/client";

/**
 * Resumen del pago de Mercado Pago que se guarda en `payments.raw_webhook_data`
 * para conciliar a mano (F3-08). Antes se guardaba el pago completo, que trae
 * datos de la compradora (email, documento, teléfono) y de la tarjeta (primeros
 * 6 y últimos 4 dígitos, titular): nada de eso hace falta para auditar un cobro.
 */

interface MercadoPagoPaymentLike {
  id?: number | string;
  status?: string;
  status_detail?: string;
  external_reference?: string;
  order?: { id?: number | string };
  date_created?: string;
  date_approved?: string;
  date_last_updated?: string;
  money_release_date?: string;
  payment_method_id?: string;
  payment_type_id?: string;
  installments?: number;
  currency_id?: string;
  transaction_amount?: number;
  transaction_amount_refunded?: number;
  transaction_details?: {
    net_received_amount?: number;
    total_paid_amount?: number;
    installment_amount?: number;
  };
  live_mode?: boolean;
}

export function paymentSnapshot(payment: MercadoPagoPaymentLike): Prisma.InputJsonValue {
  const snapshot = {
    id: payment.id != null ? String(payment.id) : null,
    status: payment.status ?? null,
    statusDetail: payment.status_detail ?? null,
    externalReference: payment.external_reference ?? null,
    merchantOrderId: payment.order?.id != null ? String(payment.order.id) : null,
    dateCreated: payment.date_created ?? null,
    dateApproved: payment.date_approved ?? null,
    dateLastUpdated: payment.date_last_updated ?? null,
    moneyReleaseDate: payment.money_release_date ?? null,
    paymentMethodId: payment.payment_method_id ?? null,
    paymentTypeId: payment.payment_type_id ?? null,
    installments: payment.installments ?? null,
    currencyId: payment.currency_id ?? null,
    transactionAmount: payment.transaction_amount ?? null,
    transactionAmountRefunded: payment.transaction_amount_refunded ?? null,
    netReceivedAmount: payment.transaction_details?.net_received_amount ?? null,
    totalPaidAmount: payment.transaction_details?.total_paid_amount ?? null,
    installmentAmount: payment.transaction_details?.installment_amount ?? null,
    liveMode: payment.live_mode ?? null,
  };
  return snapshot;
}
