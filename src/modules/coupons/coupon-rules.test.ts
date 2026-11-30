import { describe, expect, it } from "vitest";
import { couponAmount, couponStatus, normalizeCouponCode } from "@/modules/coupons/coupon-rules";
import { computeOrderTotals } from "@/modules/orders/pricing";

describe("cupones", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  it("calcula el estado según activación y fechas", () => {
    const base = { isActive: true, startsAt: null, expiresAt: null };
    expect(couponStatus(base, now)).toBe("ACTIVE");
    expect(couponStatus({ ...base, isActive: false }, now)).toBe("INACTIVE");
    expect(couponStatus({ ...base, expiresAt: "2026-11-30T00:00:00Z" }, now)).toBe("EXPIRED");
    expect(couponStatus({ ...base, startsAt: "2026-12-05T00:00:00Z" }, now)).toBe("SCHEDULED");
  });

  it("descuenta porcentaje o monto fijo sin dejar el total en cero", () => {
    expect(couponAmount({ type: "PERCENT", value: 10 }, 89000)).toBe(8900);
    expect(couponAmount({ type: "FIXED", value: 5000 }, 89000)).toBe(5000);
    expect(couponAmount({ type: "FIXED", value: 100000 }, 89000)).toBe(88999);
    expect(normalizeCouponCode("  bien venida10 ")).toBe("BIENVENIDA10");
  });

  const order = { subtotal: 100000, shippingCost: 5000, bankTransferDiscountPercentage: 15 };

  it("combinable: el descuento por transferencia se calcula sobre lo que queda", () => {
    const totals = computeOrderTotals({ ...order, isBankTransfer: true, coupon: { amount: 10000, combinable: true } });
    expect(totals).toMatchObject({ couponDiscount: 10000, transferDiscount: 13500, discountAmount: 23500, totalAmount: 81500 });
  });

  it("no combinable: se aplica solo el descuento más grande", () => {
    const small = computeOrderTotals({ ...order, isBankTransfer: true, coupon: { amount: 10000, combinable: false } });
    expect(small).toMatchObject({ couponDiscount: 0, transferDiscount: 15000, totalAmount: 90000 });
    const big = computeOrderTotals({ ...order, isBankTransfer: true, coupon: { amount: 20000, combinable: false } });
    expect(big).toMatchObject({ couponDiscount: 20000, transferDiscount: 0, totalAmount: 85000 });
    const mp = computeOrderTotals({ ...order, isBankTransfer: false, coupon: { amount: 10000, combinable: false } });
    expect(mp).toMatchObject({ couponDiscount: 10000, totalAmount: 95000 });
  });
});
