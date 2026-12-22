/**
 * Tarifario de Paquetería de Andreani 2026 desde Buenos Aires (el PDF que
 * mandó Andreani). Es el respaldo cuando Envia no responde: la cotización en
 * vivo manda siempre que exista.
 *
 * Los precios del tarifario no incluyen IVA; acá se suma el 21%. No incluyen
 * seguro. Cuando Andreani mande el tarifario nuevo, se actualizan las tablas.
 */

export type AndreaniZone = "LOCAL" | "ZONE_1" | "ZONE_2" | "ZONE_3";
export type AndreaniService = "HOME" | "BRANCH";

/** CP del origen de los envíos (Monte Grande). "Local" = misma localidad. */
export const ORIGIN_POSTAL_CODE = 1842;

const IVA = 1.21;

/** Provincias por zona según el mapa del tarifario (códigos de provincia de Envia). */
const ZONE_BY_STATE: Record<string, Exclude<AndreaniZone, "LOCAL">> = {
  // Zona 1: centro
  BA: "ZONE_1", DF: "ZONE_1", CB: "ZONE_1", SF: "ZONE_1", ER: "ZONE_1", LP: "ZONE_1",
  // Zona 2: NEA, NOA sur, Cuyo y Comahue
  MN: "ZONE_2", CN: "ZONE_2", CC: "ZONE_2", FM: "ZONE_2", SE: "ZONE_2", TM: "ZONE_2",
  CT: "ZONE_2", LR: "ZONE_2", SJ: "ZONE_2", MZ: "ZONE_2", SL: "ZONE_2", NQ: "ZONE_2", RN: "ZONE_2",
  // Zona 3: extremo norte y Patagonia sur
  JY: "ZONE_3", SA: "ZONE_3", CH: "ZONE_3", SC: "ZONE_3", TF: "ZONE_3",
};

/** Tope de cada tramo en gramos (inclusive). */
const BRACKET_MAX_GRAMS = [500, 1000, 2000, 3000, 5000, 10_000, 15_000, 20_000, 35_000, 50_000] as const;

/** Precios sin IVA por tramo: [local, zona 1, zona 2, zona 3]. */
type Row = readonly [number, number, number, number];

const HOME_PRICES: readonly Row[] = [
  [8749.96, 10061.71, 10991.79, 11536.87],
  [8749.96, 10061.71, 10991.79, 11536.87],
  [8910.63, 10061.71, 10991.79, 11604.57],
  [9363.78, 10801.21, 12181.81, 12996.18],
  [11448.98, 14820.41, 17411.06, 18823.54],
  [14516.11, 20196.22, 24758.61, 29723.83],
  [17643.29, 28464.85, 34496.37, 41472.96],
  [18769.13, 36046.27, 44511.54, 54312.92],
  [27712.22, 58207.0, 72747.02, 89582.17],
  [31545.95, 75447.4, 96219.34, 120281.93],
];

const BRANCH_PRICES: readonly Row[] = [
  [6230.49, 7735.31, 8511.25, 8534.44],
  [6230.49, 7735.31, 8511.25, 8534.44],
  [6230.49, 8246.24, 8983.97, 9947.1],
  [6340.41, 9278.43, 10525.36, 11930.82],
  [7195.45, 12771.79, 15383.45, 17543.6],
  [11612.89, 19347.88, 23050.25, 27716.86],
  [16237.79, 28173.71, 34288.65, 40951.4],
  [18426.93, 35781.71, 44235.29, 53976.05],
  [26405.9, 57416.35, 71758.88, 88504.7],
  [30811.01, 74423.39, 94909.07, 119658.09],
];

const ZONE_COLUMN: Record<AndreaniZone, number> = { LOCAL: 0, ZONE_1: 1, ZONE_2: 2, ZONE_3: 3 };

/** Zona del tarifario para un destino. null si la provincia no se reconoce. */
export function andreaniZoneFor(destination: { postalCode: number; stateCode: string }): AndreaniZone | null {
  if (destination.postalCode === ORIGIN_POSTAL_CODE) return "LOCAL";
  return ZONE_BY_STATE[destination.stateCode] ?? null;
}

/** Precio final (con IVA, en pesos enteros). null si el paquete supera los 50 kg. */
export function andreaniFallbackPrice(params: {
  service: AndreaniService;
  zone: AndreaniZone;
  weightGrams: number;
}): number | null {
  const index = BRACKET_MAX_GRAMS.findIndex((max) => params.weightGrams <= max);
  if (index === -1) return null;
  const table = params.service === "HOME" ? HOME_PRICES : BRANCH_PRICES;
  return Math.round(table[index][ZONE_COLUMN[params.zone]] * IVA);
}
