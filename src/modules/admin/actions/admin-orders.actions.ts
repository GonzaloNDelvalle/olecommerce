"use server";

import { enqueueOrderEvent, kickOutbox } from "@/modules/connector/outbox";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guards";
import { CACHE_TAGS, expireTagsNow } from "@/lib/cache-tags";
import {
  commitReservedStock,
  releaseReservedStock,
  takeAvailableStock,
} from "@/modules/orders/inventory";
import {
  sendOrderShippedEmail,
  sendPaymentApprovedEmail,
} from "@/lib/email";
import {
  createZipnovaShipment,
  findCityIdByZipcode,
  getZipnovaConfig,
  quoteZipnova,
  ZipnovaError,
} from "@/lib/zipnova";
import { parsePostalCode } from "@/modules/orders/shipping-rates";
import { buildZipnovaItems, pickCheapestHomeDelivery } from "@/modules/orders/zipnova-shipping";
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ProductStatus,
} from "@prisma/client";

export interface ShippingAddressSnapshotDTO {
  recipient?: string;
  documentNumber?: string;
  phone?: string;
  street?: string;
  number?: string;
  apartment?: string | null;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  pickupAddress?: string | null;
}

export interface AdminOrderItemDTO {
  id: string;
  variantId: string;
  productName: string;
  variantSku: string;
  sizeName: string;
  colorName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface AdminOrderDTO {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  subtotal: number;
  discountAmount: number;
  couponCode?: string | null;
  shippingCost: number;
  totalAmount: number;
  customerDocument: string;
  shippingAddress: ShippingAddressSnapshotDTO;
  shippingMethodName: string | null;
  deliveryType: "HOME_DELIVERY" | "PICKUP" | null;
  carrier: string | null;
  trackingCode: string | null;
  shippedAt: string | null;
  /** Id del envío creado en Zipnova (null = todavía no se creó). */
  zipnovaShipmentId: number | null;
  notes: string | null;
  createdAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  };
  items: AdminOrderItemDTO[];
  payment: {
    id: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    preferenceId: string | null;
    paymentId: string | null;
    paymentMethod: string | null;
    paymentType: string | null;
    installments: number;
    paidAt: string | null;
  } | null;
}

export interface AdminDashboardSummaryDTO {
  totalRevenueArs: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  activeProductsCount: number;
  recentOrders: AdminOrderDTO[];
}

export type AdminOrderMutationResult =
  | {
      success: true;
      message: string;
    }
  | {
      success: false;
      error: string;
    };

function mapOrderToDTO(order: {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  subtotal: unknown;
  discountAmount: unknown;
  couponCode?: string | null;
  shippingCost: unknown;
  totalAmount: unknown;
  customerDocument: string;
  shippingAddress: unknown;
  shippingMethodName?: string | null;
  deliveryType?: "HOME_DELIVERY" | "PICKUP" | null;
  carrier?: string | null;
  trackingCode?: string | null;
  shippedAt?: Date | null;
  zipnovaShipmentId?: number | null;
  notes: string | null;
  createdAt: Date;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  };
  items: {
    id: string;
    variantId: string;
    productName: string;
    variantSku: string;
    sizeName: string;
    colorName: string;
    quantity: number;
    unitPrice: unknown;
    subtotal: unknown;
  }[];
  payment: {
    id: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    preferenceId: string | null;
    paymentId: string | null;
    paymentMethod: string | null;
    paymentType: string | null;
    installments: number;
    paidAt: Date | null;
  } | null;
}): AdminOrderDTO {
  const addressObj =
    typeof order.shippingAddress === "object" && order.shippingAddress !== null
      ? (order.shippingAddress as ShippingAddressSnapshotDTO)
      : {};

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discountAmount),
    couponCode: order.couponCode,
    shippingCost: Number(order.shippingCost),
    totalAmount: Number(order.totalAmount),
    customerDocument: order.customerDocument,
    shippingAddress: addressObj,
    shippingMethodName: order.shippingMethodName ?? null,
    deliveryType: order.deliveryType ?? null,
    carrier: order.carrier ?? null,
    trackingCode: order.trackingCode ?? null,
    shippedAt: order.shippedAt ? order.shippedAt.toISOString() : null,
    zipnovaShipmentId: order.zipnovaShipmentId ?? null,
    notes: order.notes,
    createdAt: order.createdAt.toISOString(),
    user: order.user,
    items: order.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      productName: item.productName,
      variantSku: item.variantSku,
      sizeName: item.sizeName,
      colorName: item.colorName,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      subtotal: Number(item.subtotal),
    })),
    payment: order.payment
      ? {
          id: order.payment.id,
          provider: order.payment.provider,
          status: order.payment.status,
          preferenceId: order.payment.preferenceId,
          paymentId: order.payment.paymentId,
          paymentMethod: order.payment.paymentMethod,
          paymentType: order.payment.paymentType,
          installments: order.payment.installments,
          paidAt: order.payment.paidAt
            ? order.payment.paidAt.toISOString()
            : null,
        }
      : null,
  };
}

/**
 * Obtiene el listado completo de órdenes para `/admin/ordenes`,
 * opcionalmente filtrado por estado (PENDING, PAID, CANCELLED, etc.).
 */
export async function getAdminOrders(
  statusFilter?: OrderStatus
): Promise<AdminOrderDTO[]> {
  await requireAdmin();

  const orders = await db.order.findMany({
    where: statusFilter ? { status: statusFilter } : undefined,
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
      items: true,
      payment: {
        select: {
          id: true,
          provider: true,
          status: true,
          preferenceId: true,
          paymentId: true,
          paymentMethod: true,
          paymentType: true,
          installments: true,
          paidAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return orders.map(mapOrderToDTO);
}

/**
 * Obtiene el detalle completo de una orden por su UUID para `/admin/ordenes/[id]`.
 */
export async function getAdminOrderById(
  orderId: string
): Promise<AdminOrderDTO | null> {
  await requireAdmin();

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
      items: true,
      payment: {
        select: {
          id: true,
          provider: true,
          status: true,
          preferenceId: true,
          paymentId: true,
          paymentMethod: true,
          paymentType: true,
          installments: true,
          paidAt: true,
        },
      },
    },
  });

  if (!order) return null;
  return mapOrderToDTO(order);
}

/**
 * Acredita manualmente el pago de una orden en estado PENDING -> PAID
 * (Flujo de validación por Transferencia Bancaria / Efectivo por parte del Administrador).
 * Descuenta de forma atómica tanto el stock físico (`stock`) como la reserva (`reservedStock`).
 */
export async function approveManualOrderPayment(
  orderId: string
): Promise<AdminOrderMutationResult> {
  await requireAdmin();

  try {
    const transitionedToPaid = await db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: true,
          payment: true,
        },
      });

      if (!order) {
        throw new Error("La orden solicitada no existe.");
      }

      if (order.status === OrderStatus.PAID) {
        return false;
      }

      if (
        order.status !== OrderStatus.PENDING &&
        order.status !== OrderStatus.CANCELLED
      ) {
        throw new Error(
          `No es posible acreditar manualmente una orden en estado ${order.status}.`
        );
      }

      // 1. Transición atómica a PAID (ante dos solicitudes simultáneas, solo una gana).
      //    Se admite CANCELLED para el caso en que la orden venció por falta de pago
      //    pero la transferencia llegó tarde.
      const previousStatus = order.status;
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: previousStatus },
        data: {
          status: OrderStatus.PAID,
        },
      });

      if (claimed.count === 0) {
        return false;
      }

      // 2. Conciliar inventario
      if (previousStatus === OrderStatus.PENDING) {
        // La orden tenía unidades reservadas: se convierten en venta
        await commitReservedStock(tx, order.items);
      } else {
        // La reserva ya se había liberado: hay que volver a tomar stock disponible
        for (const item of order.items) {
          const taken = await takeAvailableStock(
            tx,
            item.variantId,
            item.quantity
          );
          if (!taken) {
            throw new Error(
              `No hay stock suficiente de ${item.productName} (${item.variantSku}) para reactivar la orden #${order.orderNumber}. Ajustá el inventario o reintegrá el pago.`
            );
          }
        }
      }

      // 3. Registrar / actualizar el registro de Payment como APPROVED (Transferencia / Efectivo)
      const now = new Date();
      const current = await tx.payment.findUnique({ where: { orderId }, select: { provider: true } });
      const manualProvider =
        current?.provider === PaymentProvider.CASH ? PaymentProvider.CASH : PaymentProvider.BANK_TRANSFER;
      await tx.payment.upsert({
        where: { orderId },
        update: {
          provider: manualProvider,
          status: PaymentStatus.APPROVED,
          paymentMethod: "transferencia_efectivo",
          paymentType: "manual_validation",
          statusDetail: "manual_admin_approval",
          paidAt: now,
        },
        create: {
          orderId,
          provider: PaymentProvider.BANK_TRANSFER,
          status: PaymentStatus.APPROVED,
          paymentMethod: "transferencia_efectivo",
          paymentType: "manual_validation",
          installments: 1,
          transactionAmount: order.totalAmount,
          statusDetail: "manual_admin_approval",
          paidAt: now,
        },
      });

      // Aviso al sistema de gestión, en la misma transacción que el cambio de la orden
      await enqueueOrderEvent(tx, "order.paid", orderId);

      return true;
    });

    // 4. Email transaccional "Pago Acreditado" (solo si la orden efectivamente pasó a PAID ahora)
    if (transitionedToPaid) {
      kickOutbox();
      await sendPaymentApprovedEmail(orderId);
    }

    revalidatePath("/admin");
    revalidatePath("/admin/ordenes");
    revalidatePath(`/admin/ordenes/${orderId}`);
    revalidatePath("/admin/productos");
    expireTagsNow(CACHE_TAGS.catalog);

      return {
      success: true,
      message:
        "Pago manual acreditado con éxito. La orden pasó a estado PAID y se descontó el stock definitivo.",
    };
  } catch (error) {
    console.error("[approveManualOrderPayment] Error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Ocurrió un error al intentar acreditar el pago manualmente.",
    };
  }
}

/**
 * Despacha una orden en estado PAID -> SHIPPED, guardando empresa de envío (`carrier`),
 * código de seguimiento (`trackingCode`) y fecha de despacho (`shippedAt`),
 * y dispara inmediatamente el correo transaccional "Tu paquete está en viaje".
 */
export async function dispatchAdminOrder(
  orderId: string,
  payload: {
    carrier: string;
    trackingCode: string;
  }
): Promise<AdminOrderMutationResult> {
  await requireAdmin();

  const carrier = payload.carrier?.trim();
  const trackingCode = payload.trackingCode?.trim();

  if (!carrier) {
    return {
      success: false,
      error: "Seleccioná la empresa de envío.",
    };
  }

  if (!trackingCode) {
    return {
      success: false,
      error: "Ingresá el código de seguimiento del envío.",
    };
  }

  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: { id: true, orderNumber: true, status: true },
    });

    if (!order) {
      return {
        success: false,
        error: "La orden solicitada no existe.",
      };
    }

    if (
      order.status !== OrderStatus.PAID &&
      order.status !== OrderStatus.PROCESSING
    ) {
      return {
        success: false,
        error: `Solo se pueden despachar órdenes pagadas (estado actual: ${order.status}).`,
      };
    }

    const now = new Date();
    await db.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.SHIPPED,
        carrier,
        trackingCode,
        shippedAt: now,
      },
    });

    // Disparar inmediatamente el email "Tu paquete está en viaje"
    await sendOrderShippedEmail(orderId);

    revalidatePath("/admin");
    revalidatePath("/admin/ordenes");
    revalidatePath(`/admin/ordenes/${orderId}`);
    revalidatePath("/mi-cuenta");

    return {
      success: true,
      message: `Orden #${order.orderNumber} despachada (${carrier} • ${trackingCode}) y notificación enviada por correo.`,
    };
  } catch (error) {
    console.error("[dispatchAdminOrder] Error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Ocurrió un error al despachar el pedido.",
    };
  }
}

/**
 * Crea en Zipnova el envío de una orden pagada con entrega a domicilio: vuelve a
 * cotizar, contrata el transporte más barato, y guarda el id del envío, el
 * transporte y el código de seguimiento en la orden. NO la marca como despachada
 * ni avisa a la clienta: eso se hace después con "Despachar", una vez revisado.
 */
export async function createZipnovaShipmentForOrder(orderId: string): Promise<AdminOrderMutationResult> {
  await requireAdmin();

  const config = getZipnovaConfig();
  if (!config) {
    return { success: false, error: "Zipnova no está configurada (faltan las variables ZIPNOVA_* en el servidor)." };
  }

  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { email: true } },
        items: {
          select: {
            quantity: true,
            productName: true,
            variant: { select: { product: { select: { weightInGrams: true, length: true, width: true, height: true } } } },
          },
        },
      },
    });
    if (!order) return { success: false, error: "La orden solicitada no existe." };
    if (order.zipnovaShipmentId) {
      return { success: false, error: `Esta orden ya tiene un envío en Zipnova (#${order.zipnovaShipmentId}).` };
    }
    if (order.status !== OrderStatus.PAID && order.status !== OrderStatus.PROCESSING) {
      return { success: false, error: `Solo se puede crear el envío de órdenes pagadas (estado actual: ${order.status}).` };
    }
    if (order.deliveryType !== "HOME_DELIVERY") {
      return { success: false, error: "Esta orden es de retiro: no lleva envío." };
    }

    const address = (order.shippingAddress ?? {}) as ShippingAddressSnapshotDTO;
    const zipcode = parsePostalCode(address.postalCode);
    if (!address.street || !address.number || zipcode === null || !address.recipient) {
      return { success: false, error: "La dirección de la orden está incompleta (calle, número, código postal o destinatario)." };
    }

    const cityId = await findCityIdByZipcode(config, String(zipcode));
    if (cityId === null) {
      return { success: false, error: `Zipnova no reconoce el código postal ${zipcode}.` };
    }

    const items = buildZipnovaItems(
      order.items.map((item) => ({
        productName: item.productName,
        quantity: item.quantity,
        weightGrams: item.variant.product.weightInGrams,
        lengthCm: item.variant.product.length === null ? null : Number(item.variant.product.length),
        widthCm: item.variant.product.width === null ? null : Number(item.variant.product.width),
        heightCm: item.variant.product.height === null ? null : Number(item.variant.product.height),
      })),
    );
    const declaredValue = Number(order.subtotal);

    const options = await quoteZipnova(config, { cityId, zipcode: String(zipcode), declaredValue, items });
    const option = pickCheapestHomeDelivery(options);
    if (!option) {
      return { success: false, error: "Zipnova no devolvió ningún transporte disponible para este destino." };
    }

    const shipment = await createZipnovaShipment(config, {
      externalId: `OL-${order.orderNumber}`,
      option,
      declaredValue,
      items,
      destination: {
        name: address.recipient,
        document: address.documentNumber ?? order.customerDocument,
        email: order.user.email,
        phone: address.phone ?? "",
        street: address.street,
        streetNumber: address.number,
        streetExtras: address.apartment ?? null,
        cityId,
        zipcode: String(zipcode),
      },
    });

    const carrier = shipment.carrierName ?? option.carrierName;
    await db.order.update({
      where: { id: orderId },
      data: { zipnovaShipmentId: shipment.id, carrier, trackingCode: shipment.trackingId },
    });

    revalidatePath(`/admin/ordenes/${orderId}`);
    revalidatePath("/admin/ordenes");

    return {
      success: true,
      message: `Envío creado en Zipnova (#${shipment.id}) con ${carrier}. Revisalo en Zipnova y después tocá "Despachar" para avisar a la clienta.`,
    };
  } catch (error) {
    console.error("[createZipnovaShipmentForOrder] Error:", error instanceof Error ? error.message : error);
    return {
      success: false,
      error: error instanceof ZipnovaError ? error.message : "No se pudo crear el envío en Zipnova.",
    };
  }
}

/**
 * Cancela una orden en estado PENDING -> CANCELLED dentro de una transacción segura (`db.$transaction`)
 * y restituye automáticamente las unidades reservadas (`reservedStock`) al stock disponible
 * de cada variante de prenda involucrada.
 */
export async function cancelAdminOrder(
  orderId: string
): Promise<AdminOrderMutationResult> {
  await requireAdmin();

  try {
    await db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: true,
        },
      });

      if (!order) {
        throw new Error("La orden solicitada no existe.");
      }

      if (order.status === OrderStatus.CANCELLED) {
        return;
      }

      if (order.status !== OrderStatus.PENDING) {
        throw new Error(
          `Solo se pueden cancelar órdenes en estado PENDING (estado actual: ${order.status}).`
        );
      }

      // 1. Transición atómica de PENDING a CANCELLED
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.PENDING },
        data: { status: OrderStatus.CANCELLED },
      });

      if (claimed.count === 0) {
        return;
      }

      // 2. Restituir las unidades reservadas al stock disponible de cada variante
      await releaseReservedStock(tx, order.items);

      // 3. Marcar el Payment asociado como CANCELLED
      await tx.payment.updateMany({
        where: { orderId },
        data: { status: PaymentStatus.CANCELLED },
      });
    });

    revalidatePath("/admin");
    revalidatePath("/admin/ordenes");
    revalidatePath(`/admin/ordenes/${orderId}`);
    revalidatePath("/admin/productos");
    expireTagsNow(CACHE_TAGS.catalog);
    revalidatePath("/mi-cuenta");

    return {
      success: true,
      message:
        "Orden cancelada con éxito. Las unidades reservadas fueron restituidas al stock disponible.",
    };
  } catch (error) {
    console.error("[cancelAdminOrder] Error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Ocurrió un error al cancelar la orden.",
    };
  }
}

/**
 * Obtiene los indicadores ejecutivos (KPIs) y las últimas 5 órdenes para `/admin`.
 */
export async function getAdminDashboardSummary(): Promise<AdminDashboardSummaryDTO> {
  await requireAdmin();

  const [
    paidAggregation,
    paidOrdersCount,
    pendingOrdersCount,
    activeProductsCount,
    recentOrdersRaw,
  ] = await Promise.all([
    db.order.aggregate({
      where: {
        status: {
          in: [
            OrderStatus.PAID,
            OrderStatus.PROCESSING,
            OrderStatus.SHIPPED,
            OrderStatus.DELIVERED,
          ],
        },
      },
      _sum: { totalAmount: true },
    }),
    db.order.count({
      where: { status: OrderStatus.PAID },
    }),
    db.order.count({
      where: { status: OrderStatus.PENDING },
    }),
    db.product.count({
      where: { status: ProductStatus.ACTIVE },
    }),
    db.order.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
        items: true,
        payment: {
          select: {
            id: true,
            provider: true,
            status: true,
            preferenceId: true,
            paymentId: true,
            paymentMethod: true,
            paymentType: true,
            installments: true,
            paidAt: true,
          },
        },
      },
    }),
  ]);

  return {
    totalRevenueArs: Number(paidAggregation._sum.totalAmount ?? 0),
    paidOrdersCount,
    pendingOrdersCount,
    activeProductsCount,
    recentOrders: recentOrdersRaw.map(mapOrderToDTO),
  };
}
