import { Preference } from "mercadopago";
import { db } from "@/lib/db";
import { getMercadoPagoConfig } from "@/lib/mercadopago";
import { OrderStatus } from "@prisma/client";
import { getAppUrl } from "@/lib/app-url";
import {
  hoursFromNow,
  MP_CASH_TTL_HOURS,
  MP_CHECKOUT_TTL_HOURS,
} from "@/modules/orders/order-expiration";

export type CreatePreferenceResult =
  | {
      success: true;
      preferenceId: string;
      initPoint: string;
    }
  | {
      success: false;
      error: string;
    };

interface PreferenceLine {
  variantSku: string;
  productName: string;
  colorName: string;
  sizeName: string;
  quantity: number;
  unitPrice: unknown;
}

/**
 * Ítems de la preferencia. Con cupón, el descuento se reparte en proporción a
 * cada línea (la línea va como 1 unidad para no arrastrar redondeos), así el
 * total que cobra Mercado Pago es exactamente el de la orden.
 */
function buildPreferenceItems(items: PreferenceLine[], couponDiscount: number) {
  const lines = items.map((item) => Number(item.unitPrice) * item.quantity);
  const total = lines.reduce((sum, line) => sum + line, 0);
  let remaining = couponDiscount;

  return items.map((item, index) => {
    const description = `${item.productName} - Color ${item.colorName} - Talle ${item.sizeName}`;
    const title = `${item.productName} (${item.colorName} - Talle ${item.sizeName})`;
    // Datos que recomienda el checklist de calidad de Mercado Pago (mejoran la aprobación y la prevención de fraude)
    const base = { id: item.variantSku, description, category_id: "fashion", currency_id: "ARS" };
    if (couponDiscount <= 0) {
      return { ...base, title, quantity: item.quantity, unit_price: Number(item.unitPrice) };
    }
    const share =
      index === items.length - 1 ? remaining : Math.round((couponDiscount * lines[index]) / total);
    remaining -= share;
    return {
      ...base,
      title: item.quantity > 1 ? `${item.quantity} x ${title}` : title,
      quantity: 1,
      unit_price: Math.round((lines[index] - share) * 100) / 100,
    };
  });
}

/*
 * Esto NO es una Server Action: las funciones de un archivo "use server" son endpoints
 * públicos. Solo se llama desde otras acciones del servidor (checkout y reintento de pago).
 */

/**
 * Recibe el orderId generado en el checkout, consulta la orden y sus ítems en Prisma
 * y crea una Preference en MercadoPago (Checkout Pro).
 * Retorna el init_point oficial para redirigir a la compradora.
 */
export async function createMercadoPagoPreference(
  orderId: string
): Promise<CreatePreferenceResult> {
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: {
        user: true,
        items: true,
        payment: true,
      },
    });

    if (!order) {
      return {
        success: false,
        error: "La orden solicitada no existe.",
      };
    }

    if (order.status !== OrderStatus.PENDING) {
      return {
        success: false,
        error: `La orden #${order.orderNumber} ya fue procesada (${order.status}).`,
      };
    }

    const rawAppUrl = getAppUrl();
    const appUrl = rawAppUrl.replace(/\/$/, "");

    // Si MP_WEBHOOK_URL está configurada (y no es el placeholder de ejemplo), la priorizamos;
    // de lo contrario, usamos NEXT_PUBLIC_APP_URL (donde podés colocar directamente tu URL de ngrok).
    const rawWebhookUrl = process.env.MP_WEBHOOK_URL?.trim();
    const hasCustomWebhookUrl =
      Boolean(rawWebhookUrl) &&
      !rawWebhookUrl!.includes("tu-tunel-o-dominio.com");

    const webhookBaseUrl = (
      hasCustomWebhookUrl ? rawWebhookUrl! : appUrl
    ).replace(/\/$/, "");

    const notificationUrl = `${webhookBaseUrl}/api/webhooks/mercadopago`;

    if (webhookBaseUrl.includes("localhost")) {
      console.warn(
        `⚠️ [createMercadoPagoPreference] ATENCIÓN: notification_url apunta a "${notificationUrl}". MercadoPago no puede notificar a localhost; asegurate de poner tu URL https://... de ngrok en NEXT_PUBLIC_APP_URL o MP_WEBHOOK_URL dentro de .env.`
      );
    } else {
      console.log(
        `🔔 [createMercadoPagoPreference] notification_url configurada hacia: ${notificationUrl}`
      );
    }

    // Definición explícita del objeto back_urls con las 3 rutas requeridas
    const backUrls = {
      success: `${appUrl}/checkout/confirmacion/${order.id}?status=approved`,
      failure: `${appUrl}/checkout?status=rejected&orderId=${order.id}`,
      pending: `${appUrl}/checkout/confirmacion/${order.id}?status=pending`,
    };

    const isHttpsAppUrl = appUrl.startsWith("https://");

    const mpConfig = getMercadoPagoConfig();
    const preferenceClient = new Preference(mpConfig);

    const docType = order.customerDocument.length > 8 ? "CUIT" : "DNI";

    const preferenceResponse = await preferenceClient.create({
      body: {
        external_reference: order.id,
        // Lo que ve la clienta en el resumen de su tarjeta (máx. 22 caracteres)
        statement_descriptor: "OL INDUMENTI",
        items: buildPreferenceItems(order.items, Number(order.couponDiscount)),
        payer: {
          name: order.user.firstName,
          surname: order.user.lastName,
          email: order.user.email,
          identification: {
            type: docType,
            number: order.customerDocument,
          },
        },
        // Costo de envío calculado en el checkout (Mercado Pago lo suma al total)
        ...(Number(order.shippingCost) > 0
          ? {
              shipments: {
                mode: "not_specified",
                cost: Number(order.shippingCost),
              },
            }
          : {}),
        back_urls: backUrls,
        ...(isHttpsAppUrl ? { auto_return: "approved" } : {}),
        notification_url: notificationUrl,
        // El link de pago vence junto con la reserva de stock de la orden; los
        // cupones de efectivo (Rapipago / Pago Fácil) vencen a MP_CASH_TTL_HOURS.
        expires: true,
        expiration_date_from: new Date().toISOString(),
        expiration_date_to: hoursFromNow(MP_CHECKOUT_TTL_HOURS).toISOString(),
        date_of_expiration: hoursFromNow(MP_CASH_TTL_HOURS).toISOString(),
      },
    });

    if (!preferenceResponse.id || !preferenceResponse.init_point) {
      throw new Error(
        "MercadoPago no devolvió una URL de pago válida (init_point)."
      );
    }

    // Guardar el preferenceId en nuestra tabla Payment asociada a la orden
    await db.payment.update({
      where: { orderId: order.id },
      data: {
        preferenceId: preferenceResponse.id,
      },
    });

    const redirectUrl =
      process.env.MP_USE_SANDBOX === "true" &&
      preferenceResponse.sandbox_init_point
        ? preferenceResponse.sandbox_init_point
        : preferenceResponse.init_point;

    return {
      success: true,
      preferenceId: preferenceResponse.id,
      initPoint: redirectUrl,
    };
  } catch (error) {
    console.error("[createMercadoPagoPreference] Error:", error);
    return {
      success: false,
      // No se expone el mensaje del SDK de Mercado Pago (puede traer detalles internos)
      error: "No se pudo generar el link de pago con Mercado Pago. Intentá nuevamente.",
    };
  }
}
