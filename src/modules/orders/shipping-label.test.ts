import { describe, expect, it } from "vitest";
import { formatARS } from "@/lib/format";
import { currentQuotes, shippingPriceLabel, usableQuotes } from "./shipping-label";

const quoted = { available: true, cost: 9802, zoneName: null } as const;
const pending = { available: false, reason: "postal_code_required" } as const;

describe("shippingPriceLabel", () => {
  it("muestra que está cotizando en un método que necesita cotización", () => {
    expect(shippingPriceLabel({ quote: pending, needsQuote: true, isQuoting: true })).toBe("Cotizando…");
  });

  it("no muestra el precio viejo mientras vuelve a cotizar", () => {
    expect(shippingPriceLabel({ quote: quoted, needsQuote: true, isQuoting: true })).toBe("Cotizando…");
  });

  it("mantiene el precio fijo aunque otro método esté cotizando", () => {
    expect(shippingPriceLabel({ quote: quoted, needsQuote: false, isQuoting: true })).toBe(formatARS(9802));
  });

  it("muestra sin cargo, precio o nada según la cotización", () => {
    expect(shippingPriceLabel({ quote: { ...quoted, cost: 0 }, needsQuote: false, isQuoting: false })).toBe("Sin cargo");
    expect(shippingPriceLabel({ quote: quoted, needsQuote: true, isQuoting: false })).toBe(formatARS(9802));
    expect(shippingPriceLabel({ quote: pending, needsQuote: true, isQuoting: false })).toBeNull();
  });
});

describe("currentQuotes", () => {
  const quotes = { envio: quoted };

  it("usa la cotización del CP y carrito actuales", () => {
    expect(currentQuotes({ key: "1425|a", quotes }, "1425|a")).toBe(quotes);
  });

  it("descarta la de otro CP o carrito, para que el total no la sume", () => {
    expect(currentQuotes({ key: "1425|a", quotes }, "5000|a")).toBeNull();
    expect(currentQuotes(null, "5000|a")).toBeNull();
  });
});

describe("usableQuotes", () => {
  it("trata la respuesta vacía (límite de consultas) como un fallo", () => {
    expect(usableQuotes({})).toBeNull();
  });

  it("deja pasar una respuesta con cotizaciones", () => {
    const quotes = { envio: quoted };
    expect(usableQuotes(quotes)).toBe(quotes);
  });
});
