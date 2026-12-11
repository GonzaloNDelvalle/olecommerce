import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

const money = (n: Prisma.Decimal | number | string) => Number(n).toFixed(2);

/** Forma de `order` del contrato (sección 4), igual para `order.paid` y para `GET /orders`. */
export async function orderPayload(db: Db, orderId: string) {
  const o = await db.order.findUnique({ where: { id: orderId }, include: { items: true, payment: true } });
  if (!o) return null;
  const provider = o.payment?.provider ?? "MERCADOPAGO";
  return {
    id: o.id,
    number: o.orderNumber,
    paidAt: (o.payment?.paidAt ?? o.updatedAt).toISOString(),
    subtotal: money(o.subtotal),
    discountAmount: money(o.discountAmount),
    couponCode: o.couponCode,
    couponDiscount: money(o.couponDiscount),
    shippingCost: money(o.shippingCost),
    totalAmount: money(o.totalAmount),
    payment: { provider, method: provider === "MERCADOPAGO" ? (o.payment?.paymentType ?? "") : "", installments: o.payment?.installments ?? 1 },
    deliveryType: o.deliveryType ?? null,
    lines: o.items.map((i) => ({ sku: i.variantSku, quantity: i.quantity, unitPrice: money(i.unitPrice), subtotal: money(i.subtotal) })),
  };
}

/** `GET /orders?paidSince=`: órdenes pagadas desde esa fecha, para recuperar eventos perdidos. */
export async function paidOrdersSince(db: Db, since: Date) {
  const rows = await db.order.findMany({
    where: { status: { in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] }, payment: { paidAt: { gte: since } } },
    select: { id: true },
    orderBy: { orderNumber: "asc" },
    take: 500,
  });
  const orders = [];
  for (const r of rows) {
    const p = await orderPayload(db, r.id);
    if (p) orders.push(p);
  }
  return { orders };
}
