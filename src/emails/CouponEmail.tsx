import { Text } from "react-email";
import { getAppUrl } from "@/lib/app-url";
import { EmailLayout } from "@/emails/components/EmailLayout";
import { EmailButton } from "@/emails/components/EmailButton";
import { InfoPanel, InfoRow } from "@/emails/components/InfoPanel";
import { paragraphStyle, smallMutedStyle } from "@/emails/theme";

export interface EmailCoupon {
  code: string;
  /** "10% OFF" o "$ 5.000 OFF". */
  label: string;
  /** Fecha de vencimiento ya formateada (null = sin vencimiento). */
  expiresOn: string | null;
  minSubtotal: string | null;
}

/** Bloque con el código y sus condiciones (también lo usa la bienvenida). */
export function CouponPanel({ coupon }: { coupon: EmailCoupon }) {
  return (
    <InfoPanel title="Tu cupón">
      <InfoRow label="Código">{coupon.code}</InfoRow>
      <InfoRow label="Descuento" mono={false}>{coupon.label}</InfoRow>
      {coupon.minSubtotal && <InfoRow label="Compra mínima" mono={false}>{coupon.minSubtotal}</InfoRow>}
      <InfoRow label="Vence" mono={false}>{coupon.expiresOn ?? "Sin vencimiento"}</InfoRow>
      <Text style={{ ...smallMutedStyle, marginTop: "12px" }}>
        Ingresalo al finalizar tu compra. Es de un solo uso por cuenta.
      </Text>
    </InfoPanel>
  );
}

/** Envío de un cupón desde el panel (cumpleaños u otra ocasión). */
export default function CouponEmail({ coupon, birthday }: { coupon: EmailCoupon; birthday?: boolean }) {
  return (
    <EmailLayout
      preview={`${coupon.label} para vos en OL.`}
      eyebrow={birthday ? "Cumpleaños" : "Beneficio"}
      title={birthday ? "¡Feliz cumpleaños!" : "Un regalo para vos"}
    >
      <Text style={paragraphStyle}>
        {birthday
          ? "Queremos festejarlo con vos: te dejamos un descuento para tu próxima compra."
          : "Te dejamos un descuento para tu próxima compra."}
      </Text>
      <CouponPanel coupon={coupon} />
      <EmailButton href={`${getAppUrl()}/productos`} label="Ver la colección" />
    </EmailLayout>
  );
}

CouponEmail.PreviewProps = {
  coupon: { code: "CUMPLE15", label: "15% OFF", expiresOn: "31/12/2026", minSubtotal: null },
  birthday: true,
};
