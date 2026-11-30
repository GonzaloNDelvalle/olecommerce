/** Reglas de los cupones (funciones puras, usables en servidor y navegador). */

export const COUPON_KINDS = [
  { id: "GENERAL", label: "General" },
  { id: "WELCOME", label: "Bienvenida (newsletter)" },
  { id: "BIRTHDAY", label: "Cumpleaños" },
] as const;

export type CouponKindId = (typeof COUPON_KINDS)[number]["id"];
export type CouponTypeId = "PERCENT" | "FIXED";
export type CouponStatus = "ACTIVE" | "SCHEDULED" | "EXPIRED" | "INACTIVE";

export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  ACTIVE: "Activo",
  SCHEDULED: "Programado",
  EXPIRED: "Vencido",
  INACTIVE: "Desactivado",
};

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export function couponStatus(
  coupon: { isActive: boolean; startsAt: Date | string | null; expiresAt: Date | string | null },
  now: Date = new Date(),
): CouponStatus {
  if (!coupon.isActive) return "INACTIVE";
  if (coupon.expiresAt && new Date(coupon.expiresAt) <= now) return "EXPIRED";
  if (coupon.startsAt && new Date(coupon.startsAt) > now) return "SCHEDULED";
  return "ACTIVE";
}

/**
 * Cuánto descuenta sobre las prendas. Siempre queda al menos $1 por cobrar
 * (Mercado Pago no admite ítems en $0).
 */
export function couponAmount(
  coupon: { type: CouponTypeId; value: number },
  subtotal: number,
): number {
  if (subtotal <= 0 || coupon.value <= 0) return 0;
  const raw =
    coupon.type === "PERCENT" ? Math.round((subtotal * Math.min(coupon.value, 100)) / 100) : Math.round(coupon.value);
  return Math.max(0, Math.min(raw, subtotal - 1));
}

/** "15% OFF" o "$ 5.000 OFF". */
export function couponLabel(coupon: { type: CouponTypeId; value: number }): string {
  return coupon.type === "PERCENT"
    ? `${coupon.value}% OFF`
    : `$ ${Math.round(coupon.value).toLocaleString("es-AR")} OFF`;
}
