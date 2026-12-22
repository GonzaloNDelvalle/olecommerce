/**
 * Cálculos de precios del checkout. Funciones puras (sin base de datos), las
 * mismas que usa el servidor al crear la orden y la UI para mostrar totales.
 */

/** Precio con el % de descuento del producto, redondeado a pesos enteros. */
export function applyDiscount(price: number, discountPercentage: number): number {
  if (!discountPercentage || discountPercentage <= 0) return price;
  const pct = Math.min(discountPercentage, 100);
  return Math.round(price * (1 - pct / 100));
}

/**
 * Precio de transferencia / efectivo de una variante (lo fija el sistema de gestión), con el % de
 * descuento del producto aplicado igual que al precio de lista. Null si la variante no lo tiene.
 */
export function cashFinalPrice(cashPrice: number | null | undefined, discountPercentage: number): number | null {
  if (cashPrice === null || cashPrice === undefined || !(cashPrice > 0)) return null;
  return applyDiscount(cashPrice, discountPercentage);
}

/**
 * Precio unitario al pagar por transferencia o efectivo: el propio de la variante si lo tiene (nunca más
 * que el de lista) y, si no, el de lista con el % global de la tienda.
 */
export function transferUnitPrice(cardUnit: number, cashUnit: number | null, globalPercentage: number): number {
  if (cashUnit !== null) return Math.min(cashUnit, cardUnit);
  const pct = Math.max(0, globalPercentage);
  return pct > 0 ? applyDiscount(cardUnit, pct) : cardUnit;
}

/**
 * Ahorro total por pagar con transferencia / efectivo, antes del cupón. Las variantes sin precio propio
 * siguen el % global sin redondear por línea (igual que antes); las que lo tienen, su diferencia exacta.
 */
export function transferSavingsFor(
  lines: { cardUnit: number; cashUnit: number | null; quantity: number }[],
  globalPercentage: number
): number {
  const pct = Math.max(0, globalPercentage) / 100;
  let savings = 0;
  for (const l of lines) {
    savings += l.cashUnit !== null ? Math.max(0, l.cardUnit - l.cashUnit) * l.quantity : l.cardUnit * l.quantity * pct;
  }
  return savings;
}

import type { RateTable } from "@/modules/orders/shipping-rates";

/** CARRIER_BRANCH: envío a una sucursal de Andreani elegida por la clienta. */
export type DeliveryType = "HOME_DELIVERY" | "CARRIER_BRANCH" | "PICKUP";

export interface ShippingRule {
  id: string;
  name: string;
  description: string | null;
  type: DeliveryType;
  price: number;
  /** Envío gratis cuando el subtotal llega a este monto (null = nunca) */
  freeShippingThreshold: number | null;
  estimatedDelivery: string | null;
  /** ENVIA: Andreani en vivo; si no responde, tarifario de Andreani y por último `price` / `rateTable`. */
  provider: "MANUAL" | "ENVIA";
  /** Provincias habilitadas; vacío = todo el país */
  provinces: string[];
  /** Tarifa por CP y peso; null = precio fijo (`price`). */
  rateTable: RateTable | null;
}

export function isShippingAvailableFor(
  rule: Pick<ShippingRule, "provinces">,
  province: string
): boolean {
  return rule.provinces.length === 0 || rule.provinces.includes(province);
}

/** Costo de envío para un subtotal (ya con descuentos de producto). */
export function computeShippingCost(
  rule: Pick<ShippingRule, "price" | "freeShippingThreshold">,
  subtotal: number
): number {
  if (
    rule.freeShippingThreshold !== null &&
    subtotal >= rule.freeShippingThreshold
  ) {
    return 0;
  }
  return Math.max(0, rule.price);
}

export interface OrderTotals {
  subtotal: number;
  discountAmount: number;
  /** Parte de `discountAmount` que viene del cupón. */
  couponDiscount: number;
  /** Parte de `discountAmount` que viene de pagar en efectivo o transferencia. */
  transferDiscount: number;
  shippingCost: number;
  totalAmount: number;
}

/**
 * Totales de la orden. Los descuentos se aplican sobre las prendas, no sobre el
 * envío. El cupón (uno por compra) se acumula con los descuentos activos: se
 * resta primero y la transferencia / efectivo descuenta sobre lo que queda.
 */
export function computeOrderTotals(params: {
  subtotal: number;
  shippingCost: number;
  isBankTransfer: boolean;
  bankTransferDiscountPercentage: number;
  coupon?: { amount: number } | null;
  /** Ahorro por transferencia calculado línea por línea (`transferSavingsFor`); si falta, rige el % global. */
  transferSavings?: number;
}): OrderTotals {
  const percentage = params.isBankTransfer ? Math.max(0, params.bankTransferDiscountPercentage) / 100 : 0;
  const couponDiscount = Math.max(0, Math.min(params.coupon?.amount ?? 0, params.subtotal));
  // El cupón se resta primero: el ahorro por transferencia se reparte en proporción a lo que queda
  const transferDiscount =
    params.isBankTransfer && params.transferSavings !== undefined
      ? params.subtotal > 0
        ? Math.round((params.transferSavings * (params.subtotal - couponDiscount)) / params.subtotal)
        : 0
      : Math.round((params.subtotal - couponDiscount) * percentage);
  const discountAmount = couponDiscount + transferDiscount;
  return {
    subtotal: params.subtotal,
    discountAmount,
    couponDiscount,
    transferDiscount,
    shippingCost: params.shippingCost,
    totalAmount: Math.max(0, params.subtotal - discountAmount + params.shippingCost),
  };
}
