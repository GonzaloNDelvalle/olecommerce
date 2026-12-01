import { describe, expect, it } from "vitest";
import { cleanProfileUrl, seoDescription } from "./metadata";

describe("seoDescription", () => {
  const fallback = "Colección Basic de OL. Indumenti. Envíos a todo el país.";

  it("usa la automática si el texto cargado no describe nada", () => {
    for (const custom of [null, undefined, "", "   ", "nnnn", "mmm"]) {
      expect(seoDescription(custom, fallback)).toBe(fallback);
    }
  });

  it("respeta un texto suficiente, sin saltos de línea y recortado", () => {
    const text = "Jeans wide leg, pantalones de pinzas\n y cortes rectos para todos los días.";
    expect(seoDescription(text, fallback)).toBe(
      "Jeans wide leg, pantalones de pinzas y cortes rectos para todos los días."
    );
    expect(seoDescription("a".repeat(400), fallback)).toHaveLength(155);
  });
});

describe("cleanProfileUrl", () => {
  it("quita los parámetros de rastreo", () => {
    expect(cleanProfileUrl("https://www.instagram.com/ol.indumenti?srtk=abc&utm_source=qr")).toBe(
      "https://www.instagram.com/ol.indumenti"
    );
    expect(cleanProfileUrl("no es una url")).toBe("no es una url");
  });
});
