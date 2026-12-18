import { formatARS } from "@/lib/format";
import type { ShippingQuote } from "./shipping-rates";

/** Precio que muestra el checkout para un envío. null = todavía no hay precio. */
export function shippingPriceLabel({
  quote,
  needsQuote,
  isQuoting,
}: {
  quote: ShippingQuote;
  needsQuote: boolean;
  isQuoting: boolean;
}): string | null {
  if (needsQuote && isQuoting) return "Cotizando…";
  if (!quote.available) return null;
  return quote.cost === 0 ? "Sin cargo" : formatARS(quote.cost);
}

/** Cotizaciones que valen para el CP y carrito actuales; las de otra clave no suman al total. */
export function currentQuotes<T>(quoted: { key: string; quotes: T | null } | null, key: string): T | null {
  return quoted?.key === key ? quoted.quotes : null;
}

/** La acción responde vacío al superar el límite de consultas: se trata como un fallo. */
export function usableQuotes<T extends object>(quotes: T): T | null {
  return Object.keys(quotes).length > 0 ? quotes : null;
}
