/** Lo mínimo de un resultado de `Payment.search` que usa la conciliación. */
export interface PaymentSearchSummary {
  id?: string | number;
  status?: string;
  date_created?: string;
}

/** Un pago en curso (efectivo, revisión) mantiene viva la reserva. */
const IN_FLIGHT_STATUSES = new Set(["pending", "in_process", "authorized"]);

/**
 * Elige qué pago de una orden aplicar al conciliar:
 * 1. Un pago aprobado (acredita la orden).
 * 2. Si no hay, un pago en curso (un cupón de efectivo pendiente extiende el plazo).
 * 3. Si no, el más reciente (registra el rechazo; la orden vence igual).
 * Devuelve `null` si la orden no tiene pagos.
 */
export function pickPaymentToReconcile(
  payments: PaymentSearchSummary[]
): string | null {
  const withId = payments.filter((p) => p.id != null && String(p.id) !== "");
  if (withId.length === 0) return null;

  const newestFirst = [...withId].sort(
    (a, b) =>
      Date.parse(b.date_created ?? "") - Date.parse(a.date_created ?? "") || 0
  );

  const chosen =
    newestFirst.find((p) => p.status === "approved") ??
    newestFirst.find((p) => IN_FLIGHT_STATUSES.has(p.status ?? "")) ??
    newestFirst[0];

  return String(chosen.id);
}
