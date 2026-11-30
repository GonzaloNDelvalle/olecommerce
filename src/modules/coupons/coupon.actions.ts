"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { checkCoupon, type ValidCoupon } from "@/modules/coupons/coupon-service";

const inputSchema = z.object({
  code: z.string().trim().min(1, "Escribí el código.").max(40),
  subtotal: z.number().int().nonnegative(),
});

export type CouponPreview = { success: true; coupon: ValidCoupon } | { success: false; error: string };

/**
 * Vista previa en el checkout: existencia, vigencia y compra mínima. Las
 * condiciones personales (un uso por cuenta, email) se verifican al confirmar.
 */
export async function previewCoupon(input: z.input<typeof inputSchema>): Promise<CouponPreview> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Revisá el código." };
  }
  if (!(await consumeRateLimit(RATE_LIMITS.coupon))) {
    return { success: false, error: "Hiciste muchos intentos. Probá de nuevo en un rato." };
  }
  const result = await checkCoupon(db, parsed.data.code, parsed.data.subtotal);
  return result.ok ? { success: true, coupon: result.coupon } : { success: false, error: result.error };
}
