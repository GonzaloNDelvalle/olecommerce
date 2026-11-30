import type { Coupon } from "@prisma/client";
import type { EmailCoupon } from "@/emails/CouponEmail";
import { couponLabel } from "@/modules/coupons/coupon-rules";

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

/** Datos de un cupón tal como se muestran en un email. */
export function toEmailCoupon(coupon: Coupon): EmailCoupon {
  return {
    code: coupon.code,
    label: couponLabel({ type: coupon.type, value: Number(coupon.value) }),
    expiresOn: coupon.expiresAt ? dateFormatter.format(coupon.expiresAt) : null,
    minSubtotal:
      coupon.minSubtotal === null ? null : `$ ${Number(coupon.minSubtotal).toLocaleString("es-AR")}`,
  };
}
