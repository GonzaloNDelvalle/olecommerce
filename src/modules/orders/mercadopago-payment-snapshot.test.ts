import { describe, expect, it } from "vitest";
import { paymentSnapshot } from "./mercadopago-payment-snapshot";

const fullPayment = {
  id: 123456789,
  status: "approved",
  status_detail: "accredited",
  external_reference: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
  order: { id: 987654 },
  date_created: "2026-12-03T10:00:00.000-03:00",
  date_approved: "2026-12-03T10:00:05.000-03:00",
  payment_method_id: "visa",
  payment_type_id: "credit_card",
  installments: 3,
  currency_id: "ARS",
  transaction_amount: 232700,
  transaction_details: { net_received_amount: 220000, total_paid_amount: 232700, installment_amount: 77566.67 },
  live_mode: true,
  // Datos personales que NO se deben guardar
  payer: {
    email: "compradora@example.com",
    identification: { type: "DNI", number: "30111222" },
    phone: { number: "1155550000" },
  },
  card: {
    first_six_digits: "450995",
    last_four_digits: "3704",
    cardholder: { name: "NOMBRE APELLIDO", identification: { number: "30111222" } },
  },
  additional_info: { payer: { first_name: "Nombre", last_name: "Apellido" } },
};

describe("paymentSnapshot", () => {
  it("guarda lo necesario para conciliar un cobro", () => {
    expect(paymentSnapshot(fullPayment)).toMatchObject({
      id: "123456789",
      status: "approved",
      externalReference: fullPayment.external_reference,
      merchantOrderId: "987654",
      paymentMethodId: "visa",
      installments: 3,
      transactionAmount: 232700,
      netReceivedAmount: 220000,
      liveMode: true,
    });
  });

  it("no guarda datos de la compradora ni de la tarjeta", () => {
    const stored = JSON.stringify(paymentSnapshot(fullPayment));
    for (const secret of ["compradora@example.com", "30111222", "1155550000", "450995", "3704", "NOMBRE APELLIDO", "Apellido"]) {
      expect(stored).not.toContain(secret);
    }
  });

  it("tolera pagos con campos faltantes", () => {
    expect(paymentSnapshot({})).toMatchObject({ id: null, status: null, transactionAmount: null });
  });
});
