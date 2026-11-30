/** Tarjetas que se muestran en la ficha (id = `payment_method_id` de Mercado Pago). */
export const CARD_BRANDS = [
  { id: "visa", label: "Visa" },
  { id: "master", label: "Mastercard" },
  { id: "amex", label: "American Express" },
  { id: "naranja", label: "Naranja X" },
  { id: "cabal", label: "Cabal" },
] as const;

export type CardBrandId = (typeof CARD_BRANDS)[number]["id"];

export interface InstallmentPlan {
  installments: number;
  installmentAmount: number;
  totalAmount: number;
  interestFree: boolean;
  /** Costo financiero total, tal como lo informa Mercado Pago (ej. "218,01%"). */
  cft: string | null;
  tea: string | null;
}

interface PayerCost {
  installments?: unknown;
  installment_rate?: unknown;
  installment_amount?: unknown;
  total_amount?: unknown;
  labels?: unknown;
}

/** Hasta esta cantidad de cuotas la tienda las ofrece sin interés. */
export const INTEREST_FREE_INSTALLMENTS = 3;

/**
 * Planes que se muestran en la ficha: de 1 a 3 cuotas, siempre al precio de
 * lista, sin interés y con CFT y TEA 0%; de ahí en más, lo que informa Mercado
 * Pago. La cuenta de Mercado Pago tiene que tener activa esa promoción: es la
 * que define lo que se cobra al pagar.
 */
export function buildPaymentPlans(amount: number, providerPlans: InstallmentPlan[]): InstallmentPlan[] {
  const interestFree = Array.from({ length: INTEREST_FREE_INSTALLMENTS }, (_, index): InstallmentPlan => {
    const installments = index + 1;
    return {
      installments,
      installmentAmount: Math.ceil(amount / installments),
      totalAmount: amount,
      interestFree: true,
      cft: "0,00%",
      tea: "0,00%",
    };
  });
  return [...interestFree, ...providerPlans.filter((plan) => plan.installments > INTEREST_FREE_INSTALLMENTS)];
}

/** Convierte la respuesta de `/v1/payment_methods/installments`. */
export function parseInstallments(payload: unknown): InstallmentPlan[] {
  if (!Array.isArray(payload)) return [];
  const costs = (payload[0] as { payer_costs?: unknown } | undefined)?.payer_costs;
  if (!Array.isArray(costs)) return [];

  return (costs as PayerCost[])
    .flatMap((cost) => {
      const installments = Number(cost.installments);
      const installmentAmount = Number(cost.installment_amount);
      const totalAmount = Number(cost.total_amount);
      if (!(installments > 0) || !(installmentAmount > 0) || !(totalAmount > 0)) return [];
      const labels = Array.isArray(cost.labels) ? cost.labels.join("|") : "";
      return [
        {
          installments,
          installmentAmount,
          totalAmount,
          interestFree: Number(cost.installment_rate) === 0,
          cft: /CFT_([\d.,]+%)/.exec(labels)?.[1] ?? null,
          tea: /TEA_([\d.,]+%)/.exec(labels)?.[1] ?? null,
        },
      ];
    })
    .sort((a, b) => a.installments - b.installments);
}
