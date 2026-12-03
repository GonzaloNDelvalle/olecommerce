import { describe, expect, it } from "vitest";
import { pickPaymentToReconcile } from "./payment-reconciliation-pick";

describe("pickPaymentToReconcile", () => {
  it("devuelve null si la orden no tiene pagos", () => {
    expect(pickPaymentToReconcile([])).toBeNull();
    expect(pickPaymentToReconcile([{ status: "approved" }])).toBeNull();
  });

  it("prioriza el pago aprobado aunque haya rechazos más nuevos", () => {
    expect(
      pickPaymentToReconcile([
        { id: "3", status: "rejected", date_created: "2026-12-03T12:00:00Z" },
        { id: "2", status: "approved", date_created: "2026-12-03T11:00:00Z" },
        { id: "1", status: "rejected", date_created: "2026-12-03T10:00:00Z" },
      ])
    ).toBe("2");
  });

  it("sin aprobado, elige el pago en curso (cupón de efectivo pendiente)", () => {
    expect(
      pickPaymentToReconcile([
        { id: "5", status: "rejected", date_created: "2026-12-03T12:00:00Z" },
        { id: "4", status: "pending", date_created: "2026-12-03T11:00:00Z" },
      ])
    ).toBe("4");
  });

  it("si todos fallaron, elige el más reciente", () => {
    expect(
      pickPaymentToReconcile([
        { id: 7, status: "rejected", date_created: "2026-12-03T09:00:00Z" },
        { id: 8, status: "cancelled", date_created: "2026-12-03T10:00:00Z" },
      ])
    ).toBe("8");
  });
});
