"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guards";
import { CACHE_TAGS, expireTagsNow } from "@/lib/cache-tags";
import { assertAllowedMediaUrl } from "@/lib/cloudinary";
import { sendCouponEmail } from "@/lib/email";
import { toEmailCoupon } from "@/modules/coupons/coupon-email";
import {
  couponStatus,
  normalizeCouponCode,
  type CouponKindId,
  type CouponStatus,
  type CouponTypeId,
} from "@/modules/coupons/coupon-rules";
import { readPopup, type PopupDTO } from "@/modules/content/popup";

export type CouponMutationResult =
  | { success: true; message: string }
  | { success: false; error: string };

export interface AdminCouponDTO {
  id: string;
  code: string;
  description: string | null;
  kind: CouponKindId;
  type: CouponTypeId;
  value: number;
  minSubtotal: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  combinable: boolean;
  assignedEmail: string | null;
  status: CouponStatus;
  uses: number;
}

const couponSchema = z
  .object({
    id: z.string().uuid().optional(),
    code: z
      .string()
      .transform(normalizeCouponCode)
      .pipe(z.string().regex(/^[A-Z0-9_-]{3,40}$/, "El código usa de 3 a 40 letras, números o guiones.")),
    description: z.string().trim().max(160),
    kind: z.enum(["GENERAL", "WELCOME", "BIRTHDAY"]),
    type: z.enum(["PERCENT", "FIXED"]),
    value: z.number().positive("El descuento tiene que ser mayor a 0.").max(10_000_000),
    minSubtotal: z.number().positive().max(100_000_000).nullable(),
    startsAt: z.string().datetime().nullable(),
    expiresAt: z.string().datetime().nullable(),
    isActive: z.boolean(),
    combinable: z.boolean(),
    assignedEmail: z.string().trim().toLowerCase().email("El email personal no es válido.").max(255).nullable(),
  })
  .refine((data) => data.type !== "PERCENT" || data.value <= 90, {
    message: "El porcentaje no puede superar el 90%.",
  })
  .refine((data) => !data.startsAt || !data.expiresAt || new Date(data.expiresAt) > new Date(data.startsAt), {
    message: "El vencimiento tiene que ser posterior al inicio.",
  });

export type CouponInput = z.input<typeof couponSchema>;

export async function getAdminCoupons(): Promise<AdminCouponDTO[]> {
  await requireAdmin();

  const coupons = await db.coupon.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { redemptions: { where: { order: { status: { not: OrderStatus.CANCELLED } } } } } },
    },
  });
  return coupons.map((coupon) => ({
    id: coupon.id,
    code: coupon.code,
    description: coupon.description,
    kind: coupon.kind,
    type: coupon.type,
    value: Number(coupon.value),
    minSubtotal: coupon.minSubtotal === null ? null : Number(coupon.minSubtotal),
    startsAt: coupon.startsAt?.toISOString() ?? null,
    expiresAt: coupon.expiresAt?.toISOString() ?? null,
    isActive: coupon.isActive,
    combinable: coupon.combinable,
    assignedEmail: coupon.assignedEmail,
    status: couponStatus(coupon),
    uses: coupon._count.redemptions,
  }));
}

export async function saveAdminCoupon(input: CouponInput): Promise<CouponMutationResult> {
  await requireAdmin();

  const parsed = couponSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Revisá el cupón." };
  }
  const { id, startsAt, expiresAt, description, ...rest } = parsed.data;
  const data = {
    ...rest,
    description: description || null,
    startsAt: startsAt ? new Date(startsAt) : null,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
  };

  const duplicated = await db.coupon.findUnique({ where: { code: data.code }, select: { id: true } });
  if (duplicated && duplicated.id !== id) {
    return { success: false, error: `Ya existe un cupón con el código ${data.code}.` };
  }

  if (id) await db.coupon.update({ where: { id }, data });
  else await db.coupon.create({ data });

  revalidatePath("/admin/cupones");
  return { success: true, message: id ? "Cupón actualizado." : "Cupón creado." };
}

/** Borra un cupón sin usos; si ya se usó, lo desactiva para conservar el historial. */
export async function deleteAdminCoupon(id: string): Promise<CouponMutationResult> {
  await requireAdmin();
  if (!z.string().uuid().safeParse(id).success) return { success: false, error: "Cupón inválido." };

  const uses = await db.couponRedemption.count({ where: { couponId: id } });
  if (uses > 0) {
    await db.coupon.update({ where: { id }, data: { isActive: false } });
    revalidatePath("/admin/cupones");
    return { success: true, message: "El cupón ya tenía usos: quedó desactivado." };
  }
  await db.coupon.deleteMany({ where: { id } });
  revalidatePath("/admin/cupones");
  return { success: true, message: "Cupón eliminado." };
}

/** Envía el cupón por email (ej: saludo de cumpleaños). */
export async function sendAdminCoupon(id: string, email: string): Promise<CouponMutationResult> {
  await requireAdmin();
  const parsed = z.object({ id: z.string().uuid(), email: z.string().trim().email() }).safeParse({ id, email });
  if (!parsed.success) return { success: false, error: "Ingresá un email válido." };

  const coupon = await db.coupon.findUnique({ where: { id: parsed.data.id } });
  if (!coupon) return { success: false, error: "Cupón inválido." };
  if (couponStatus(coupon) !== "ACTIVE") return { success: false, error: "El cupón no está activo." };
  if (coupon.assignedEmail && coupon.assignedEmail !== parsed.data.email.toLowerCase()) {
    return { success: false, error: `Este cupón es personal de ${coupon.assignedEmail}.` };
  }

  const result = await sendCouponEmail({
    to: parsed.data.email,
    coupon: toEmailCoupon(coupon),
    birthday: coupon.kind === "BIRTHDAY",
  });
  return result.success
    ? { success: true, message: `Cupón enviado a ${parsed.data.email}.` }
    : { success: false, error: "No se pudo enviar el email." };
}

// ==========================================
// POP-UP DE LA PORTADA
// ==========================================

const popupSchema = z.object({
  enabled: z.boolean(),
  imageUrl: z.string().trim().max(1000).nullable(),
  title: z.string().trim().min(2, "Escribí el título del pop-up.").max(120),
  text: z.string().trim().max(300),
  buttonLabel: z.string().trim().min(2, "Escribí el texto del botón.").max(40),
});

export async function getAdminPopup(): Promise<PopupDTO> {
  await requireAdmin();
  return readPopup();
}

export async function saveAdminPopup(input: z.input<typeof popupSchema>): Promise<CouponMutationResult> {
  await requireAdmin();

  const parsed = popupSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Revisá el pop-up." };
  }
  const data = parsed.data;
  try {
    data.imageUrl = data.imageUrl ? assertAllowedMediaUrl(data.imageUrl) : null;
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Imagen inválida." };
  }

  await db.popup.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  expireTagsNow(CACHE_TAGS.siteContent);
  revalidatePath("/admin/cupones");
  return { success: true, message: "Pop-up publicado." };
}
