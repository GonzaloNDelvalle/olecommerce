import { describe, expect, it } from "vitest";
import { mostCommon, slugify } from "./catalog-utils";

describe("catálogo del conector", () => {
  it("slugify saca acentos y símbolos", () => {
    expect(slugify("Vestido Lino & Seda — Ñandú")).toBe("vestido-lino-seda-nandu");
    expect(slugify("???")).toBe("producto");
  });
  it("mostCommon elige el precio más repetido y, en empate, el menor", () => {
    expect(mostCommon([100, 200, 200, 300])).toBe(200);
    expect(mostCommon([300, 100, 100, 300])).toBe(100);
    expect(mostCommon([5])).toBe(5);
  });
});
