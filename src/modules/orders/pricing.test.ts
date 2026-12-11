import { describe, expect, it } from "vitest";
import {
  applyDiscount,
  cashFinalPrice,
  transferSavingsFor,
  transferUnitPrice,
  computeOrderTotals,
  computeShippingCost,
  isShippingAvailableFor,
} from "./pricing";

describe("applyDiscount", () => {
  it("devuelve el precio sin cambios cuando no hay descuento", () => {
    expect(applyDiscount(54000, 0)).toBe(54000);
  });

  it("aplica el porcentaje y redondea a pesos enteros", () => {
    expect(applyDiscount(118000, 10)).toBe(106200);
    expect(applyDiscount(99999, 15)).toBe(84999);
  });

  it("nunca baja de 0 aunque el descuento supere 100%", () => {
    expect(applyDiscount(1000, 150)).toBe(0);
  });
});

describe("computeShippingCost", () => {
  const rule = { price: 9500, freeShippingThreshold: 250000 };

  it("cobra el costo cuando no se llega al mínimo", () => {
    expect(computeShippingCost(rule, 249999)).toBe(9500);
  });

  it("es gratis al alcanzar el mínimo", () => {
    expect(computeShippingCost(rule, 250000)).toBe(0);
  });

  it("sin mínimo configurado siempre cobra", () => {
    expect(
      computeShippingCost({ price: 5000, freeShippingThreshold: null }, 1e9)
    ).toBe(5000);
  });
});

describe("isShippingAvailableFor", () => {
  it("una lista vacía significa todo el país", () => {
    expect(isShippingAvailableFor({ provinces: [] }, "Salta")).toBe(true);
  });

  it("respeta las provincias habilitadas", () => {
    const rule = { provinces: ["Ciudad Autónoma de Buenos Aires"] };
    expect(
      isShippingAvailableFor(rule, "Ciudad Autónoma de Buenos Aires")
    ).toBe(true);
    expect(isShippingAvailableFor(rule, "Córdoba")).toBe(false);
  });
});

describe("computeOrderTotals", () => {
  it("con Mercado Pago no hay descuento", () => {
    expect(
      computeOrderTotals({
        subtotal: 100000,
        shippingCost: 9500,
        isBankTransfer: false,
        bankTransferDiscountPercentage: 15,
      })
    ).toEqual({
      subtotal: 100000,
      discountAmount: 0,
      couponDiscount: 0,
      transferDiscount: 0,
      shippingCost: 9500,
      totalAmount: 109500,
    });
  });

  it("el descuento por transferencia no se aplica sobre el envío", () => {
    const totals = computeOrderTotals({
      subtotal: 100000,
      shippingCost: 9500,
      isBankTransfer: true,
      bankTransferDiscountPercentage: 15,
    });
    expect(totals.discountAmount).toBe(15000);
    expect(totals.totalAmount).toBe(94500);
  });
});

describe("precio de transferencia por variante", () => {
  it("cashFinalPrice aplica el descuento del producto y devuelve null sin precio propio", () => {
    expect(cashFinalPrice(44990, 0)).toBe(44990);
    expect(cashFinalPrice(40000, 10)).toBe(36000);
    expect(cashFinalPrice(null, 10)).toBeNull();
    expect(cashFinalPrice(0, 10)).toBeNull();
  });
  it("transferUnitPrice usa el propio (nunca mayor al de lista) y si no, el % global", () => {
    expect(transferUnitPrice(53763, 44990, 15)).toBe(44990);
    expect(transferUnitPrice(40000, 50000, 15)).toBe(40000);
    expect(transferUnitPrice(40000, null, 15)).toBe(34000);
    expect(transferUnitPrice(40000, null, 0)).toBe(40000);
  });
  it("sin precios propios el total es igual que con el % global de antes", () => {
    const base = { subtotal: 100000, shippingCost: 5000, isBankTransfer: true, bankTransferDiscountPercentage: 15 };
    const legacy = computeOrderTotals(base);
    const lines = transferSavingsFor([{ cardUnit: 50000, cashUnit: null, quantity: 2 }], 15);
    expect(computeOrderTotals({ ...base, transferSavings: lines })).toEqual(legacy);
    const withCoupon = { ...base, coupon: { amount: 10000 } };
    expect(computeOrderTotals({ ...withCoupon, transferSavings: lines })).toEqual(computeOrderTotals(withCoupon));
  });
  it("con precio propio el ahorro es la diferencia exacta y el cupón lo reparte en proporción", () => {
    const savings = transferSavingsFor([{ cardUnit: 53763, cashUnit: 44990, quantity: 2 }], 15);
    expect(savings).toBe(17546);
    const t = computeOrderTotals({ subtotal: 107526, shippingCost: 0, isBankTransfer: true, bankTransferDiscountPercentage: 15, transferSavings: savings });
    expect(t.totalAmount).toBe(89980);
    const c = computeOrderTotals({ subtotal: 107526, shippingCost: 0, isBankTransfer: true, bankTransferDiscountPercentage: 15, transferSavings: savings, coupon: { amount: 10000 } });
    expect(c.couponDiscount).toBe(10000);
    expect(c.transferDiscount).toBe(Math.round((17546 * 97526) / 107526));
  });
  it("mezcla de líneas con y sin precio propio", () => {
    expect(transferSavingsFor([{ cardUnit: 10000, cashUnit: 8000, quantity: 1 }, { cardUnit: 20000, cashUnit: null, quantity: 1 }], 10)).toBe(2000 + 2000);
  });
  it("no hay ahorro si no se paga por transferencia", () => {
    const t = computeOrderTotals({ subtotal: 50000, shippingCost: 0, isBankTransfer: false, bankTransferDiscountPercentage: 15, transferSavings: 9999 });
    expect(t.transferDiscount).toBe(0);
    expect(t.totalAmount).toBe(50000);
  });
});
