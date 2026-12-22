"use server";

import { z } from "zod";
import { ProductStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { applyDiscount } from "@/modules/orders/pricing";
import { mergeStockLines } from "@/modules/orders/inventory";
import { packageWeight, type ShippingQuote } from "@/modules/orders/shipping-rates";
import { quoteEnvia, quoteMethod } from "@/modules/shipping/envia-shipping";
import { branchesForPostalCode, type CarrierBranch } from "@/modules/shipping/branches";
import { getActiveShippingMethods } from "@/modules/settings/store-settings";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const quoteInputSchema = z.object({
  postalCode: z.string().trim().max(10),
  items: z
    .array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(50) }))
    .min(1)
    .max(50),
});

export type ShippingQuotesResult = Record<string, ShippingQuote>;

/**
 * Cotiza todos los métodos de envío activos para un CP y un carrito. Usa los
 * precios y pesos de la base (no los del navegador). Solo lectura.
 */
export async function quoteShippingForCart(input: z.input<typeof quoteInputSchema>): Promise<ShippingQuotesResult> {
  const parsed = quoteInputSchema.safeParse(input);
  if (!parsed.success) return {};
  if (!(await consumeRateLimit(RATE_LIMITS.shippingQuote))) return {};

  const items = mergeStockLines(parsed.data.items);
  const [methods, variants] = await Promise.all([
    getActiveShippingMethods(),
    db.productVariant.findMany({
      where: { id: { in: items.map((i) => i.variantId) }, isActive: true, product: { status: ProductStatus.ACTIVE } },
      select: {
        id: true,
        priceOverride: true,
        product: {
          select: { basePrice: true, discountPercentage: true, weightInGrams: true },
        },
      },
    }),
  ]);

  const byId = new Map(variants.map((v) => [v.id, v]));
  let subtotal = 0;
  const packageItems: { weightGrams: number; quantity: number }[] = [];
  for (const item of items) {
    const variant = byId.get(item.variantId);
    if (!variant) continue;
    const unit = applyDiscount(Number(variant.priceOverride ?? variant.product.basePrice), variant.product.discountPercentage ?? 0);
    subtotal += unit * item.quantity;
    packageItems.push({ weightGrams: variant.product.weightInGrams, quantity: item.quantity });
  }

  // Una sola consulta a Envia por cotización (domicilio y sucursal), solo si hay un método que la usa
  const envia = methods.some((m) => m.provider === "ENVIA")
    ? await quoteEnvia({ postalCode: parsed.data.postalCode, lines: packageItems, declaredValue: subtotal })
    : null;

  const result: ShippingQuotesResult = {};
  for (const method of methods) {
    result[method.id] = quoteMethod(
      method,
      {
        postalCode: parsed.data.postalCode,
        weightGrams: method.rateTable ? packageWeight(packageItems, method.rateTable) : 0,
        subtotal,
      },
      envia,
    );
  }
  return result;
}

export type BranchOptionsResult =
  | { success: true; branches: CarrierBranch[] }
  | { success: false; error: string };

/** Sucursales de Andreani cercanas a un CP, para elegir en el checkout. Solo lectura. */
export async function listBranchesForPostalCode(postalCode: string): Promise<BranchOptionsResult> {
  const parsed = z.string().trim().min(4).max(10).safeParse(postalCode);
  if (!parsed.success) return { success: false, error: "Ingresá un código postal válido." };
  if (!(await consumeRateLimit(RATE_LIMITS.shippingQuote))) {
    return { success: false, error: "Hiciste muchas consultas seguidas. Probá de nuevo en un rato." };
  }
  try {
    return { success: true, branches: await branchesForPostalCode(parsed.data) };
  } catch (error) {
    console.error("[envia] No se pudieron listar sucursales:", error instanceof Error ? error.message : error);
    return { success: false, error: "No pudimos cargar las sucursales de Andreani. Probá de nuevo en unos minutos." };
  }
}
