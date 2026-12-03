import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { expireStalePendingOrders } from "@/modules/orders/order-expiration";
import { reconcileMercadoPagoOrders } from "@/modules/orders/payment-reconciliation";

/**
 * Cron: concilia los pagos de Mercado Pago y después vence las órdenes PENDING
 * impagas, liberando su stock reservado.
 *
 * Vercel Cron lo invoca con `Authorization: Bearer <CRON_SECRET>` según
 * `vercel.json`. También puede llamarlo cualquier programador externo
 * (ej. cron-job.org) enviando ese mismo header.
 */
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 1. Conciliación: acredita los pagos cuyo webhook no llegó, antes de vencer nada
  const reconciliation = await reconcileMercadoPagoOrders();

  // 2. Vencimiento (sin tocar las órdenes que no se pudieron consultar en MP)
  const result = await expireStalePendingOrders(reconciliation.skippedOrderIds);

  console.log("[cron/expire-orders]", {
    reconciled: reconciliation.paid,
    reconcileFailed: reconciliation.failed,
    cancelled: result.cancelled,
    failed: result.failed,
  });

  return NextResponse.json({
    reconciledCount: reconciliation.paid.length,
    reconciledOrderNumbers: reconciliation.paid,
    reconcileFailed: reconciliation.failed,
    cancelledCount: result.cancelled.length,
    cancelledOrderNumbers: result.cancelled,
    failed: result.failed,
  });
}
