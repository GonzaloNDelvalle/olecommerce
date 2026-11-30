import { describe, expect, it } from "vitest";
import { parseInstallments } from "@/modules/orders/installments";

describe("parseInstallments", () => {
  it("toma cuotas, total y CFT/TEA, ordenadas", () => {
    const plans = parseInstallments([
      {
        payer_costs: [
          { installments: 6, installment_rate: 40.5, installment_amount: 234.17, total_amount: 1405, labels: ["CFT_218,01%|TEA_151,52%"] },
          { installments: 3, installment_rate: 0, installment_amount: 333.33, total_amount: 1000, labels: ["recommended_installment", "CFT_0,00%|TEA_0,00%"] },
        ],
      },
    ]);
    expect(plans.map((p) => p.installments)).toEqual([3, 6]);
    expect(plans[0]).toMatchObject({ interestFree: true, cft: "0,00%" });
    expect(plans[1]).toMatchObject({ interestFree: false, cft: "218,01%", tea: "151,52%", totalAmount: 1405 });
  });

  it("ignora respuestas inesperadas", () => {
    expect(parseInstallments({ message: "error" })).toEqual([]);
    expect(parseInstallments([])).toEqual([]);
  });
});
