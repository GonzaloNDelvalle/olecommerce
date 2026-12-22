import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatus } from "@prisma/client";
import {
  ArrowLeft,
  User,
  MapPin,
  CreditCard,
  Package,
  FileText,
  Landmark,
  Truck,
} from "lucide-react";
import { getAdminOrderById } from "@/modules/admin/actions/admin-orders.actions";
import { OrderStatusBadge } from "@/modules/admin/components/OrderStatusBadge";
import { ApproveManualPaymentButton } from "@/modules/admin/components/ApproveManualPaymentButton";
import { EnviaShipmentActions } from "@/modules/admin/components/EnviaShipmentActions";
import { describeShippingStatus, isShippingLocked } from "@/modules/shipping/shipping-status";
import { DispatchOrderModalButton } from "@/modules/admin/components/DispatchOrderModalButton";
import { CancelOrderButton } from "@/modules/admin/components/CancelOrderButton";

interface AdminOrderDetailPageProps {
  params: Promise<{
    id: string;
  }>;
}

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

async function OrderDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const order = await getAdminOrderById(id);

  if (!order) {
    notFound();
  }

  return (
    <div className="space-y-6">
      {/* Cabecera Ejecutiva de la Orden + Acción de Acreditación Manual */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="display text-[clamp(28px,3vw,44px)] text-ink">
              Orden #{order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-xs text-stone-500">
            Creada el {dateFormatter.format(new Date(order.createdAt))} • ID:{" "}
            <span className="font-mono">{order.id}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {order.status === OrderStatus.PENDING && (
            <>
              <ApproveManualPaymentButton
                orderId={order.id}
                orderNumber={order.orderNumber}
              />
              <CancelOrderButton
                orderId={order.id}
                orderNumber={order.orderNumber}
              />
            </>
          )}

          {/* Orden vencida/cancelada cuyo pago llegó tarde: se puede reactivar
              si todavía hay stock disponible */}
          {order.status === OrderStatus.CANCELLED && (
            <ApproveManualPaymentButton
              orderId={order.id}
              orderNumber={order.orderNumber}
            />
          )}

          {(order.status === OrderStatus.PAID || order.status === OrderStatus.PROCESSING) &&
            (order.deliveryType === "HOME_DELIVERY" || order.deliveryType === "CARRIER_BRANCH") && (
              <EnviaShipmentActions
                orderId={order.id}
                orderNumber={order.orderNumber}
                hasShipment={order.enviaShipmentId !== null}
                isLocked={isShippingLocked(order.shippingStatus)}
              />
            )}

          {order.status === OrderStatus.PAID && (
            <DispatchOrderModalButton
              orderId={order.id}
              orderNumber={order.orderNumber}
              defaultCarrier={order.carrier}
              defaultTrackingCode={order.trackingCode}
            />
          )}
        </div>
      </div>

      {/* Grilla de Información: Clienta + Domicilio + Estado de Pago */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 1. Datos de la Compradora y Facturación */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center gap-2 eyebrow text-chocolate">
            <User className="h-4 w-4 text-stone-500" />
            <h2>Datos de la Compradora</h2>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm text-stone-600">
            <div>
              <dt className="text-xs text-stone-400">Nombre y Apellido</dt>
              <dd className="font-semibold text-ink">
                {order.user.firstName} {order.user.lastName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-400">
                DNI / CUIT (Facturación ARCA)
              </dt>
              <dd className="font-mono font-medium text-ink">
                {order.customerDocument}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-400">Correo Electrónico</dt>
              <dd className="text-stone-800">{order.user.email}</dd>
            </div>
            {order.user.phone && (
              <div>
                <dt className="text-xs text-stone-400">Teléfono de Contacto</dt>
                <dd className="text-stone-800">{order.user.phone}</dd>
              </div>
            )}
          </dl>
        </section>

        {/* 2. Dirección de Envío (Snapshot Inmutable) */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center gap-2 eyebrow text-chocolate">
            <MapPin className="h-4 w-4 text-stone-500" />
            <h2>
              {order.deliveryType === "PICKUP"
                ? "Retiro"
                : order.deliveryType === "CARRIER_BRANCH"
                  ? "Envío a Sucursal"
                  : "Domicilio de Entrega"}
            </h2>
          </div>

          <div className="mt-4 space-y-2 text-sm text-stone-600">
            {order.shippingMethodName && (
              <p className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                {order.shippingMethodName}
              </p>
            )}
            {order.deliveryType === "PICKUP" ? (
              <p className="font-semibold text-ink">
                Retira en showroom
                {order.shippingAddress.pickupAddress
                  ? ` — ${order.shippingAddress.pickupAddress}`
                  : ""}
                <span className="block text-xs font-normal text-stone-500">
                  Provincia de la clienta: {order.shippingAddress.state}
                </span>
              </p>
            ) : order.deliveryType === "CARRIER_BRANCH" ? (
              <p className="font-semibold text-ink">
                Sucursal Andreani: {order.shippingAddress.branch?.name ?? "sin sucursal"}
                <span className="block text-xs font-normal text-stone-500">
                  {order.shippingAddress.branch?.address} · CP {order.shippingAddress.branch?.postalCode ?? order.shippingAddress.postalCode}
                  {order.shippingAddress.branch?.code ? ` · Código ${order.shippingAddress.branch.code}` : ""}
                </span>
              </p>
            ) : (
            <>
            <p className="font-semibold text-ink">
              {order.shippingAddress.street} {order.shippingAddress.number}
              {order.shippingAddress.apartment
                ? ` (${order.shippingAddress.apartment})`
                : ""}
            </p>
            <p>
              Código Postal:{" "}
              <strong className="text-ink">
                {order.shippingAddress.postalCode}
              </strong>
            </p>
            <p>
              {order.shippingAddress.city}, {order.shippingAddress.state}
            </p>
            </>
            )}
            {order.shippingAddress.recipient && (
              <p className="text-xs text-stone-500">
                Recibe: {order.shippingAddress.recipient}
              </p>
            )}

            {order.notes && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <FileText className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Indicaciones de entrega:</strong> {order.notes}
                </span>
              </div>
            )}

            {order.carrier && (order.trackingCode || order.enviaShipmentId) && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-stone-700" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-ink uppercase">
                    {order.shippedAt ? "Despachado" : "Envío creado"} vía {order.carrier}
                  </p>
                  {order.trackingCode && (
                    <p className="font-mono text-stone-700">
                      Código de seguimiento: <strong>{order.trackingCode}</strong>
                    </p>
                  )}
                  {order.shippingStatus && (
                    <p className="text-stone-700">
                      Estado en Andreani: <strong>{describeShippingStatus(order.shippingStatus)}</strong>
                    </p>
                  )}
                  {(order.labelUrl || order.trackingUrl) && (
                    <p className="flex flex-wrap gap-x-3 text-[11px] text-stone-500">
                      {order.labelUrl && (
                        <a href={order.labelUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-chocolate underline">
                          Descargar etiqueta (PDF)
                        </a>
                      )}
                      {order.trackingUrl && (
                        <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="underline">
                          Ver seguimiento
                        </a>
                      )}
                      {order.enviaShipmentId && <span>Envia #{order.enviaShipmentId}</span>}
                    </p>
                  )}
                  {order.shippedAt && (
                    <p className="text-[11px] text-stone-500">
                      Fecha: {dateFormatter.format(new Date(order.shippedAt))}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3. Información Financiera y Pasarela de Pago */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center gap-2 eyebrow text-chocolate">
            {order.payment?.provider !== "MERCADOPAGO" ? (
              <Landmark className="h-4 w-4 text-stone-500" />
            ) : (
              <CreditCard className="h-4 w-4 text-stone-500" />
            )}
            <h2>Información del Pago</h2>
          </div>

          {order.payment ? (
            <dl className="mt-4 space-y-2.5 text-sm text-stone-600">
              <div>
                <dt className="text-xs text-stone-400">Canal / Proveedor</dt>
                <dd className="font-semibold text-ink">
                  {order.payment.provider === "CASH"
                    ? "Efectivo en el local (Validación Manual)"
                    : order.payment.provider === "BANK_TRANSFER"
                      ? "Transferencia (Validación Manual)"
                      : "MercadoPago Checkout Pro"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-400">
                  Estado de Transacción
                </dt>
                <dd className="font-mono font-semibold text-ink">
                  {order.payment.status}
                </dd>
              </div>
              {order.payment.paymentId && (
                <div>
                  <dt className="text-xs text-stone-400">
                    ID de Pago (MercadoPago)
                  </dt>
                  <dd className="font-mono text-xs text-stone-800">
                    {order.payment.paymentId}
                  </dd>
                </div>
              )}
              {order.payment.paymentMethod && (
                <div>
                  <dt className="text-xs text-stone-400">Medio de Pago</dt>
                  <dd className="text-stone-800">
                    {order.payment.paymentMethod} ({order.payment.installments}{" "}
                    cuota/s)
                  </dd>
                </div>
              )}
              {order.payment.paidAt && (
                <div>
                  <dt className="text-xs text-stone-400">
                    Fecha de Acreditación
                  </dt>
                  <dd className="text-xs font-medium text-emerald-700">
                    {dateFormatter.format(new Date(order.payment.paidAt))}
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="mt-4 text-sm text-stone-400">
              Sin registro de pago asociado.
            </p>
          )}
        </section>
      </div>

      {/* Tabla de Prendas de la Orden y Desglose de Totales */}
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs">
        <div className="flex items-center gap-2 border-b border-stone-200 bg-stone-50 px-6 py-4 eyebrow text-chocolate">
          <Package className="h-4 w-4 text-stone-500" />
          <h2>
            Prendas Incluidas en el Pedido ({order.items.length}{" "}
            {order.items.length === 1 ? "ítem" : "ítems"})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-xs text-stone-500 uppercase">
              <tr>
                <th className="px-6 py-3.5">Prenda</th>
                <th className="px-6 py-3.5">SKU</th>
                <th className="px-6 py-3.5">Color / Talle</th>
                <th className="px-6 py-3.5 text-center">Cantidad</th>
                <th className="px-6 py-3.5 text-right">Precio Unitario</th>
                <th className="px-6 py-3.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {order.items.map((item) => (
                <tr key={item.id} className="hover:bg-stone-50/60">
                  <td className="px-6 py-4 font-medium text-ink">
                    {item.productName}
                  </td>
                  <td className="px-6 py-4 font-mono text-xs text-stone-500">
                    {item.variantSku}
                  </td>
                  <td className="px-6 py-4 text-stone-700">
                    {item.colorName} • Talle {item.sizeName}
                  </td>
                  <td className="px-6 py-4 text-center font-semibold text-ink">
                    {item.quantity}
                  </td>
                  <td className="px-6 py-4 text-right text-stone-600">
                    {arsFormatter.format(item.unitPrice)}
                  </td>
                  <td className="px-6 py-4 text-right font-semibold text-ink">
                    {arsFormatter.format(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Resumen Financiero */}
        <div className="border-t border-stone-200 bg-stone-50/70 px-6 py-5">
          <div className="ml-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal prendas</span>
              <span>{arsFormatter.format(order.subtotal)}</span>
            </div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Descuento aplicado{order.couponCode ? ` (cupón ${order.couponCode})` : ""}</span>
                <span>-{arsFormatter.format(order.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-stone-600">
              <span>Costo de envío</span>
              <span>
                {order.shippingCost > 0
                  ? arsFormatter.format(order.shippingCost)
                  : "Gratis"}
              </span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-ink">
              <span>Total de la Orden</span>
              <span>{arsFormatter.format(order.totalAmount)}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AdminOrderDetailPage({
  params,
}: AdminOrderDetailPageProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          href="/admin/ordenes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al listado de órdenes
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-xl bg-stone-200/70" />
        }
      >
        <OrderDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}
