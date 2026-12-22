import { describe, expect, it } from "vitest";
import { buildBagPackage } from "@/modules/shipping/packaging";
import { enviaStateCode } from "@/modules/shipping/provinces";

describe("buildBagPackage", () => {
  it("uses the small bag for one or two garments", () => {
    const bag = buildBagPackage([{ weightGrams: 300, quantity: 2 }]);
    expect(bag).toEqual({ weightGrams: 620, lengthCm: 30, widthCm: 25, heightCm: 6, garments: 2 });
  });

  it("uses the medium bag from three to five garments", () => {
    const bag = buildBagPackage([
      { weightGrams: 200, quantity: 2 },
      { weightGrams: 400, quantity: 1 },
    ]);
    expect(bag).toMatchObject({ weightGrams: 830, lengthCm: 40, widthCm: 30, heightCm: 9 });
  });

  it("uses the large bag from six garments", () => {
    const bag = buildBagPackage([{ weightGrams: 250, quantity: 6 }]);
    expect(bag).toMatchObject({ weightGrams: 1540, lengthCm: 50, widthCm: 40, heightCm: 18 });
  });

  it("assumes 500 g for garments without weight", () => {
    expect(buildBagPackage([{ weightGrams: 0, quantity: 1 }])?.weightGrams).toBe(520);
  });

  it("returns null for an empty cart", () => {
    expect(buildBagPackage([])).toBeNull();
  });
});

describe("enviaStateCode", () => {
  it("maps checkout province names to Envia codes", () => {
    expect(enviaStateCode("Buenos Aires")).toBe("BA");
    expect(enviaStateCode("Ciudad Autónoma de Buenos Aires")).toBe("DF");
    expect(enviaStateCode("Córdoba")).toBe("CB");
    expect(enviaStateCode("Tucumán")).toBe("TM");
    expect(enviaStateCode("Tierra del Fuego")).toBe("TF");
  });

  it("returns null for unknown names", () => {
    expect(enviaStateCode("Narnia")).toBeNull();
  });
});
