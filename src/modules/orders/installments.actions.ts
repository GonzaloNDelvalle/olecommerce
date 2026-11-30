"use server";

import { cacheLife } from "next/cache";
import { z } from "zod";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { CARD_BRANDS, parseInstallments, type InstallmentPlan } from "@/modules/orders/installments";

const inputSchema = z.object({
  amount: z.number().int().positive().max(100_000_000),
  card: z.enum(CARD_BRANDS.map((brand) => brand.id) as [string, ...string[]]),
});

export type InstallmentsResult =
  | { success: true; plans: InstallmentPlan[] }
  | { success: false };

/** Consulta cacheada. Si falla, lanza (así el error no queda guardado). */
async function fetchPlans(amount: number, card: string): Promise<InstallmentPlan[]> {
  "use cache";
  cacheLife("hours");

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) throw new Error("Falta MP_ACCESS_TOKEN");

  const query = new URLSearchParams({ amount: String(amount), payment_method_id: card });
  const response = await fetch(`https://api.mercadopago.com/v1/payment_methods/installments?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`Mercado Pago respondió ${response.status}: ${detail}`);
  }

  const plans = parseInstallments(await response.json());
  if (plans.length === 0) throw new Error("Sin planes de cuotas");
  return plans;
}

/**
 * Cuotas, total, CFT y TEA según la cuenta de Mercado Pago de la tienda (incluye
 * las promociones sin interés que estén activas). Solo lectura.
 */
export async function getInstallmentPlans(
  input: z.input<typeof inputSchema>
): Promise<InstallmentsResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { success: false };
  if (!(await consumeRateLimit(RATE_LIMITS.installments))) return { success: false };

  try {
    return { success: true, plans: await fetchPlans(parsed.data.amount, parsed.data.card) };
  } catch (error) {
    console.error("[installments] No se pudieron consultar las cuotas:", error);
    return { success: false };
  }
}
