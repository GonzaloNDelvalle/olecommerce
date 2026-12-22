/**
 * Paquete de envío de OL: la ropa va siempre en bolsa, nunca en caja. Envia no
 * tiene tipo "bolsa", así que se cotiza como `box` con las medidas de la bolsa
 * (el transporte cobra por el mayor entre peso real y volumétrico).
 *
 * Medidas por defecto; ajustarlas acá si cambian las bolsas.
 */

interface BagSize {
  /** Hasta cuántas prendas entran (inclusive). */
  maxGarments: number;
  lengthCm: number;
  widthCm: number;
  bagGrams: number;
}

const BAG_SIZES: readonly BagSize[] = [
  { maxGarments: 2, lengthCm: 30, widthCm: 25, bagGrams: 20 },
  { maxGarments: 5, lengthCm: 40, widthCm: 30, bagGrams: 30 },
  { maxGarments: Number.POSITIVE_INFINITY, lengthCm: 50, widthCm: 40, bagGrams: 40 },
];

/** Espesor que suma cada prenda doblada. */
const CM_PER_GARMENT = 3;
/** Peso que se asume para una prenda sin peso cargado. */
export const DEFAULT_GARMENT_GRAMS = 500;

export interface PackageLine {
  weightGrams: number;
  quantity: number;
}

export interface BagPackage {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  garments: number;
}

export function buildBagPackage(lines: PackageLine[]): BagPackage | null {
  const garments = lines.reduce((acc, line) => acc + line.quantity, 0);
  if (garments <= 0) return null;

  const goodsGrams = lines.reduce(
    (acc, line) => acc + (line.weightGrams > 0 ? line.weightGrams : DEFAULT_GARMENT_GRAMS) * line.quantity,
    0,
  );
  const bag = BAG_SIZES.find((size) => garments <= size.maxGarments) ?? BAG_SIZES[BAG_SIZES.length - 1];

  return {
    weightGrams: Math.round(goodsGrams + bag.bagGrams),
    lengthCm: bag.lengthCm,
    widthCm: bag.widthCm,
    heightCm: garments * CM_PER_GARMENT,
    garments,
  };
}
