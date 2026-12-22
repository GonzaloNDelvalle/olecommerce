"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guards";
import { sendAdminAlertEmail } from "@/lib/email";
import {
  cancelEnviaLabel,
  EnviaError,
  generateEnviaLabel,
  getEnviaConfig,
  rateEnvia,
  type EnviaConfig,
  type EnviaLabel,
} from "@/lib/envia";
import type { AdminOrderMutationResult } from "@/modules/admin/actions/admin-orders.actions";
import { pickAndreaniServices } from "@/modules/shipping/envia-shipping";
import { buildBagPackage, type BagPackage } from "@/modules/shipping/packaging";
import { buildLabelDestination, type OrderAddressSnapshot } from "@/modules/shipping/label-destination";
import { SHIPPING_LOCK } from "@/modules/shipping/shipping-status";

const CARRIER_NAME = "Andreani";
/** Un "Creating" más viejo que esto es de un proceso que murió a mitad de camino. */
const STALE_LOCK_MS = 2 * 60 * 1000;
const orderIdSchema = z.string().uuid();
const SHIPPABLE: OrderStatus[] = [OrderStatus.PAID, OrderStatus.PROCESSING];

type Failure = { success: false; error: string };
const fail = (error: string): Failure => ({ success: false, error });

function revalidateOrder(orderId: string): void {
  revalidatePath(`/admin/ordenes/${orderId}`);
  revalidatePath("/admin/ordenes");
}

async function setShippingStatus(orderId: string, status: string | null): Promise<void> {
  await db.order.update({ where: { id: orderId }, data: { shippingStatus: status, shippingStatusAt: status ? new Date() : null } });
}

async function loadShippableOrder(orderId: string) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      orderNumber: true,
      status: true,
      deliveryType: true,
      enviaShipmentId: true,
      subtotal: true,
      customerDocument: true,
      shippingAddress: true,
      user: { select: { email: true } },
      items: { select: { quantity: true, variant: { select: { product: { select: { weightInGrams: true } } } } } },
    },
  });
}

/** Elige el servicio de Andreani; ante cualquier error no se compró nada, así que se puede liberar la orden. */
async function pickService(
  config: EnviaConfig,
  params: { deliveryType: string | null; bag: BagPackage; declaredValue: number; destination: { postalCode: string; city: string; state: string } },
): Promise<{ ok: true; service: string } | { ok: false; error: string }> {
  try {
    const rates = await rateEnvia(config, { destination: params.destination, bag: params.bag, declaredValue: params.declaredValue });
    const picked = pickAndreaniServices(rates);
    const option = params.deliveryType === "CARRIER_BRANCH" ? picked.branch : picked.home;
    return option ? { ok: true, service: option.service } : { ok: false, error: "Andreani no ofrece este servicio para el destino de la orden." };
  } catch (error) {
    console.error("[createEnviaShipment] Cotización:", error instanceof Error ? error.message : error);
    return { ok: false, error: error instanceof EnviaError ? error.message : "No se pudo cotizar el envío en Envia." };
  }
}

/** Guarda la etiqueta comprada; reintenta una vez porque perderla obliga a revisarla a mano. */
async function saveLabel(orderId: string, label: EnviaLabel): Promise<boolean> {
  const data = {
    enviaShipmentId: label.shipmentId,
    carrier: CARRIER_NAME,
    trackingCode: label.trackingNumber,
    labelUrl: label.labelUrl,
    trackingUrl: label.trackUrl,
    shippingStatus: "Created",
    shippingStatusAt: new Date(),
  };
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await db.order.update({ where: { id: orderId }, data });
      return true;
    } catch (error) {
      console.error(
        `[createEnviaShipment] No se guardó la etiqueta ${label.trackingNumber} (intento ${attempt}):`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return false;
}

/**
 * Compra en Envia la etiqueta de Andreani de una orden pagada (a domicilio o a
 * sucursal) y guarda seguimiento, etiqueta y link de rastreo. NO avisa a la
 * clienta: el aviso sale cuando Andreani informa el despacho (webhook) o al
 * tocar "Despachar". Si no se puede saber si la compra salió, la orden queda en
 * revisión y no se puede volver a comprar hasta liberarla a mano.
 */
export async function createEnviaShipmentForOrder(orderId: string): Promise<AdminOrderMutationResult> {
  await requireAdmin();
  if (!orderIdSchema.safeParse(orderId).success) return fail("Orden inválida.");

  const config = getEnviaConfig();
  if (!config) return fail("Envia no está configurada (falta ENVIA_API_TOKEN en el servidor).");
  if (!config.origin.phone || !config.origin.email) {
    return fail("Faltan los datos del remitente (ENVIA_ORIGIN_PHONE y ENVIA_ORIGIN_EMAIL).");
  }

  const order = await loadShippableOrder(orderId);
  if (!order) return fail("La orden solicitada no existe.");
  if (order.enviaShipmentId) return fail(`Esta orden ya tiene un envío en Envia (#${order.enviaShipmentId}).`);
  if (!SHIPPABLE.includes(order.status)) return fail(`Solo se puede crear el envío de órdenes pagadas (estado actual: ${order.status}).`);

  const built = buildLabelDestination(order.deliveryType, (order.shippingAddress ?? {}) as OrderAddressSnapshot, {
    email: order.user.email,
    document: order.customerDocument,
  });
  if (!built.ok) return fail(built.error);
  const bag = buildBagPackage(order.items.map((item) => ({ weightGrams: item.variant.product.weightInGrams, quantity: item.quantity })));
  if (!bag) return fail("La orden no tiene prendas.");

  // Reserva la orden: un segundo clic (o una orden en revisión) no compra otra etiqueta
  const claimed = await db.order.updateMany({
    where: {
      id: orderId,
      enviaShipmentId: null,
      status: { in: SHIPPABLE },
      OR: [{ shippingStatus: null }, { shippingStatus: { notIn: [SHIPPING_LOCK.CREATING, SHIPPING_LOCK.REVIEW] } }],
    },
    data: { shippingStatus: SHIPPING_LOCK.CREATING, shippingStatusAt: new Date() },
  });
  if (claimed.count === 0) return fail("Esta orden ya tiene una compra de etiqueta en curso o en revisión.");

  const declaredValue = Number(order.subtotal);
  const destination = built.destination;
  const ref = `OL-${order.orderNumber}`;

  const service = await pickService(config, { deliveryType: order.deliveryType, bag, declaredValue, destination });
  if (!service.ok) {
    await setShippingStatus(orderId, null);
    return fail(service.error);
  }

  let label: EnviaLabel;
  try {
    label = await generateEnviaLabel(config, { orderReference: ref, service: service.service, declaredValue, bag, destination });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[createEnviaShipment] Compra:", message);
    if (error instanceof EnviaError && !error.uncertain) {
      await setShippingStatus(orderId, null);
      return fail(message);
    }
    await setShippingStatus(orderId, SHIPPING_LOCK.REVIEW);
    revalidateOrder(orderId);
    return fail(
      `No sabemos si Envia creó la etiqueta (${message}). Buscá la orden ${ref} en el panel de Envia: si está, cargá el seguimiento con "Despachar"; si no, tocá "Liberar" y volvé a intentar.`,
    );
  }

  if (!(await saveLabel(orderId, label))) {
    await setShippingStatus(orderId, SHIPPING_LOCK.REVIEW).catch(() => undefined);
    await sendAdminAlertEmail(`Etiqueta de Envia sin guardar — orden #${order.orderNumber}`, [
      "Envia creó la etiqueta pero no se pudo guardar en la orden.",
      `Seguimiento: ${label.trackingNumber} · Envío Envia #${label.shipmentId}`,
      'No la vuelvas a comprar: cargá el seguimiento a mano con "Despachar".',
    ]);
    return fail(`La etiqueta se creó (seguimiento ${label.trackingNumber}) pero no se pudo guardar. No la compres de nuevo: cargala con "Despachar".`);
  }

  revalidateOrder(orderId);
  return {
    success: true,
    message: `Etiqueta creada (Andreani ${label.trackingNumber}, costo ${Math.round(label.totalPrice)} ARS). Descargala e imprimila; la clienta recibe el aviso cuando Andreani informe el despacho.`,
  };
}

/**
 * Libera una orden trabada en "creando" o "en revisión", después de que el
 * admin confirmó en el panel de Envia que la etiqueta no se creó.
 */
export async function releaseEnviaShipmentLock(orderId: string): Promise<AdminOrderMutationResult> {
  await requireAdmin();
  if (!orderIdSchema.safeParse(orderId).success) return fail("Orden inválida.");

  const staleBefore = new Date(Date.now() - STALE_LOCK_MS);
  const released = await db.order.updateMany({
    where: {
      id: orderId,
      enviaShipmentId: null,
      OR: [
        { shippingStatus: SHIPPING_LOCK.REVIEW },
        { shippingStatus: SHIPPING_LOCK.CREATING, shippingStatusAt: { lt: staleBefore } },
      ],
    },
    data: { shippingStatus: null, shippingStatusAt: null },
  });
  if (released.count === 0) return fail("No hay nada para liberar (si la compra sigue en curso, esperá dos minutos).");

  revalidateOrder(orderId);
  return { success: true, message: "Orden liberada. Ya podés volver a crear el envío." };
}

/** Cancela la etiqueta de Envia de una orden todavía no despachada (Envia devuelve el saldo). */
export async function cancelEnviaShipmentForOrder(orderId: string): Promise<AdminOrderMutationResult> {
  await requireAdmin();
  if (!orderIdSchema.safeParse(orderId).success) return fail("Orden inválida.");

  const config = getEnviaConfig();
  if (!config) return fail("Envia no está configurada (falta ENVIA_API_TOKEN en el servidor).");

  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { orderNumber: true, status: true, enviaShipmentId: true, trackingCode: true, shippingStatus: true },
  });
  if (!order?.enviaShipmentId || !order.trackingCode) return fail("Esta orden no tiene un envío en Envia.");
  if (!SHIPPABLE.includes(order.status)) return fail("El envío ya fue despachado: no se puede cancelar desde acá.");
  if (order.shippingStatus === SHIPPING_LOCK.CANCELING) return fail("La cancelación ya está en curso.");

  // Reserva la cancelación: un doble clic no llama dos veces a Envia
  const claimed = await db.order.updateMany({
    where: { id: orderId, enviaShipmentId: order.enviaShipmentId, shippingStatus: order.shippingStatus },
    data: { shippingStatus: SHIPPING_LOCK.CANCELING, shippingStatusAt: new Date() },
  });
  if (claimed.count === 0) return fail("El envío cambió mientras tanto. Recargá la página.");

  try {
    await cancelEnviaLabel(config, order.trackingCode);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[cancelEnviaShipment] ${order.trackingCode}:`, message);
    await setShippingStatus(orderId, order.shippingStatus);
    return fail(error instanceof EnviaError ? message : "No se pudo cancelar el envío en Envia.");
  }

  try {
    await db.order.update({
      where: { id: orderId },
      data: { enviaShipmentId: null, carrier: null, trackingCode: null, labelUrl: null, trackingUrl: null, shippingStatus: null, shippingStatusAt: null },
    });
  } catch (error) {
    console.error(`[cancelEnviaShipment] Cancelada en Envia pero no en la orden (${order.trackingCode}):`, error instanceof Error ? error.message : error);
    await sendAdminAlertEmail(`Etiqueta cancelada sin actualizar la orden #${order.orderNumber}`, [
      `La etiqueta ${order.trackingCode} se canceló en Envia, pero la orden todavía la muestra.`,
    ]);
    return fail("La etiqueta se canceló en Envia, pero la orden no se actualizó. Avisale a soporte.");
  }

  revalidateOrder(orderId);
  return { success: true, message: "Etiqueta cancelada. Envia devuelve el costo a tu saldo." };
}
