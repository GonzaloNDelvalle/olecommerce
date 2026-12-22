import { Text } from "react-email";
import { getAppUrl } from "@/lib/app-url";
import { EmailLayout } from "@/emails/components/EmailLayout";
import { EmailButton } from "@/emails/components/EmailButton";
import { OrderSummary } from "@/emails/components/OrderSummary";
import { paragraphStyle, strongStyle } from "@/emails/theme";
import { PREVIEW_ORDER, type EmailOrderData } from "@/emails/types";

export function orderDeliveredSubject(order: EmailOrderData) {
  return `Tu pedido llegó — Orden #${order.orderNumber} | OL.`;
}

export default function OrderDeliveredEmail({ order }: { order: EmailOrderData }) {
  return (
    <EmailLayout
      preview={`Andreani entregó tu pedido #${order.orderNumber}.`}
      eyebrow={`Orden #${order.orderNumber} • Entregada`}
      title="Tu pedido llegó"
      supportEmail={order.store.supportEmail}
    >
      <Text style={paragraphStyle}>
        Hola {order.customerFirstName}, Andreani nos avisó que tu pedido{" "}
        <strong style={strongStyle}>#{order.orderNumber}</strong> ya fue
        entregado. Esperamos que lo disfrutes.
      </Text>
      <Text style={paragraphStyle}>
        Si algo no llegó como esperabas, respondé este correo y lo resolvemos.
      </Text>

      <OrderSummary order={order} />
      <EmailButton href={`${getAppUrl()}/mi-cuenta`} label="Ver mis pedidos" />
    </EmailLayout>
  );
}

OrderDeliveredEmail.PreviewProps = { order: PREVIEW_ORDER };
