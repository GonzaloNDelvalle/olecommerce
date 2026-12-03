import { NextRequest, NextResponse } from "next/server";
import {
  Payment,
  WebhookSignatureValidator,
  InvalidWebhookSignatureError,
} from "mercadopago";
import { getMercadoPagoConfig } from "@/lib/mercadopago";
import { syncMercadoPagoPayment } from "@/modules/orders/mercadopago-payment-sync";

export async function POST(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const body = await request.json().catch(() => ({}));

  // MercadoPago puede enviar el tipo y el ID por query params (Webhooks o IPN) o en el body JSON
  const eventType =
    searchParams.get("type") ??
    searchParams.get("topic") ??
    body?.type ??
    body?.topic ??
    body?.action;

  const dataId =
    searchParams.get("data.id") ??
    searchParams.get("id") ??
    body?.data?.id?.toString() ??
    body?.id?.toString();

  console.log("[MP Webhook] Notificación recibida:", {
    eventType,
    dataId,
    url: request.nextUrl.toString(),
  });

  // 1. EARLY RETURN PARA EL PING DE PRUEBA DEL PANEL DE MERCADOPAGO (ID '123456')
  if (String(dataId) === "123456") {
    console.log(
      "[MP Webhook] Ping de prueba detectado (ID: 123456). Retornando 200 OK."
    );
    return NextResponse.json(
      { message: "Test webhook exitoso" },
      { status: 200 }
    );
  }

  // Ignorar notificaciones que no tengan ID o que sean de otro tópico (ej: merchant_order)
  if (!dataId || (eventType && !String(eventType).includes("payment"))) {
    return NextResponse.json({ received: true }, { status: 200 });
  }

  // El ID de un pago de Mercado Pago es numérico: cualquier otra cosa se descarta
  // sin consultar la API ni la base (evita que se use el endpoint para generar consultas).
  if (!/^\d{1,20}$/.test(String(dataId))) {
    console.warn("[MP Webhook] data.id con formato inválido, se ignora.");
    return NextResponse.json({ received: true }, { status: 200 });
  }

  // 2. VALIDACIÓN DE FIRMA (cuando MercadoPago envía cabecera x-signature)
  const webhookSecret = process.env.MP_WEBHOOK_SECRET?.trim();
  const xSignature = request.headers.get("x-signature");
  const xRequestId = request.headers.get("x-request-id");

  if (webhookSecret && xSignature) {
    try {
      WebhookSignatureValidator.validate({
        xSignature,
        xRequestId,
        dataId: String(dataId),
        secret: webhookSecret,
      });
    } catch (err) {
      if (err instanceof InvalidWebhookSignatureError) {
        console.warn(
          `[MP Webhook] Advertencia de firma (${err.reason}) para dataId=${dataId}. Se verificará el pago directamente contra la API de MercadoPago.`
        );
      }
    }
  }

  // 3. BLOQUE TRY-CATCH PARA CONSULTA EN API DE MP Y ACTUALIZACIÓN EN PRISMA
  try {
    const mpConfig = getMercadoPagoConfig();
    const paymentClient = new Payment(mpConfig);

    // Consultar el estado real del pago en los servidores de MercadoPago
    const mpPayment = await paymentClient.get({ id: String(dataId) });

    console.log("[MP Webhook] Pago verificado en API de MP:", {
      paymentId: mpPayment.id,
      status: mpPayment.status,
      statusDetail: mpPayment.status_detail,
      externalReference: mpPayment.external_reference,
    });

    // Misma lógica que la conciliación del cron (los emails salen después de responder)
    await syncMercadoPagoPayment(mpPayment);

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("❌ [MP Webhook] Error procesando pago o actualizando DB:", {
      dataId,
      eventType,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      rawError: error,
    });

    return NextResponse.json(
      { error: "Error interno al procesar la notificación" },
      { status: 500 }
    );
  }
}
