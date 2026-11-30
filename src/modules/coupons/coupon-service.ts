import { NewsletterStatus, OrderStatus, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { couponStatus, normalizeCouponCode, type CouponTypeId } from "@/modules/coupons/coupon-rules";

/** Lectura y validación de cupones en el servidor (no son Server Actions). */

export interface ValidCoupon {
  id: string;
  code: string;
  type: CouponTypeId;
  value: number;
  combinable: boolean;
}

export type CouponCheck = { ok: true; coupon: ValidCoupon } | { ok: false; error: string };

type Client = Prisma.TransactionClient | typeof db;

const NOT_VALID = "El cupón no existe o no está disponible.";

/**
 * Valida un cupón. Con `account` se verifican además las condiciones personales:
 * email asignado, suscripción (cupón de bienvenida) y un solo uso por cuenta.
 */
export async function checkCoupon(
  client: Client,
  rawCode: string,
  subtotal: number,
  account?: { userId: string; email: string },
): Promise<CouponCheck> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return { ok: false, error: NOT_VALID };

  const coupon = await client.coupon.findUnique({ where: { code } });
  if (!coupon) return { ok: false, error: NOT_VALID };

  const status = couponStatus(coupon);
  if (status === "EXPIRED") return { ok: false, error: "Este cupón está vencido." };
  if (status !== "ACTIVE") return { ok: false, error: NOT_VALID };

  const minSubtotal = coupon.minSubtotal === null ? 0 : Number(coupon.minSubtotal);
  if (subtotal < minSubtotal) {
    return {
      ok: false,
      error: `Este cupón requiere una compra mínima de $ ${minSubtotal.toLocaleString("es-AR")}.`,
    };
  }

  if (account) {
    const email = account.email.toLowerCase();
    if (coupon.assignedEmail && coupon.assignedEmail.toLowerCase() !== email) {
      return { ok: false, error: "Este cupón es personal y pertenece a otro email." };
    }
    if (coupon.kind === "WELCOME") {
      const subscriber = await client.newsletterSubscriber.findUnique({
        where: { email },
        select: { status: true },
      });
      if (subscriber?.status !== NewsletterStatus.SUBSCRIBED) {
        return {
          ok: false,
          error: "El cupón de bienvenida es para quienes confirmaron la suscripción al newsletter con este email.",
        };
      }
    }
    const used = await client.couponRedemption.findUnique({
      where: { couponId_userId: { couponId: coupon.id, userId: account.userId } },
      select: { order: { select: { status: true } } },
    });
    // Una compra cancelada no consume el cupón
    if (used && used.order.status !== OrderStatus.CANCELLED) {
      return { ok: false, error: "Ya usaste este cupón: es de un solo uso por cuenta." };
    }
  }

  return {
    ok: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: Number(coupon.value),
      combinable: coupon.combinable,
    },
  };
}
