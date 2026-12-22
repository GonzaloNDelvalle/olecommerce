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
}): OrderTotals {
  const percentage = params.isBankTransfer ? Math.max(0, params.bankTransferDiscountPercentage) / 100 : 0;
  const couponDiscount = Math.max(0, Math.min(params.coupon?.amount ?? 0, params.subtotal));
  const transferDiscount = Math.round((params.subtotal - couponDiscount) * percentage);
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
