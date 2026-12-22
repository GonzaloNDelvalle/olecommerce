import type { ARGENTINA_PROVINCES } from "@/modules/orders/schemas/checkout.schema";

type Province = (typeof ARGENTINA_PROVINCES)[number];

/** Provincia del checkout → código de provincia de Envia (`GET /state?country_code=AR`). */
const ENVIA_STATE_CODES: Record<Province, string> = {
  "Ciudad Autónoma de Buenos Aires": "DF",
  "Buenos Aires": "BA",
  Catamarca: "CT",
  Chaco: "CC",
  Chubut: "CH",
  Córdoba: "CB",
  Corrientes: "CN",
  "Entre Ríos": "ER",
  Formosa: "FM",
  Jujuy: "JY",
  "La Pampa": "LP",
  "La Rioja": "LR",
  Mendoza: "MZ",
  Misiones: "MN",
  Neuquén: "NQ",
  "Río Negro": "RN",
  Salta: "SA",
  "San Juan": "SJ",
  "San Luis": "SL",
  "Santa Cruz": "SC",
  "Santa Fe": "SF",
  "Santiago del Estero": "SE",
  "Tierra del Fuego": "TF",
  Tucumán: "TM",
};

export function enviaStateCode(province: string): string | null {
  return (ENVIA_STATE_CODES as Record<string, string>)[province] ?? null;
}
