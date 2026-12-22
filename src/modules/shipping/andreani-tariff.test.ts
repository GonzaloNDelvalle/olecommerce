import { describe, expect, it } from "vitest";
import { andreaniFallbackPrice, andreaniZoneFor } from "@/modules/shipping/andreani-tariff";

describe("andreaniZoneFor", () => {
  it("returns LOCAL for the origin postal code (Monte Grande)", () => {
    expect(andreaniZoneFor({ postalCode: 1842, stateCode: "BA" })).toBe("LOCAL");
  });

  it("maps the light-pink provinces to zone 1", () => {
    for (const stateCode of ["BA", "DF", "CB", "SF", "ER", "LP"]) {
      expect(andreaniZoneFor({ postalCode: 1425, stateCode })).toBe("ZONE_1");
    }
  });

  it("maps north-east, cuyo and comahue provinces to zone 2", () => {
    for (const stateCode of ["MN", "CN", "CC", "FM", "SE", "TM", "CT", "LR", "SJ", "MZ", "SL", "NQ", "RN"]) {
      expect(andreaniZoneFor({ postalCode: 5000, stateCode })).toBe("ZONE_2");
    }
  });

  it("maps the far north and patagonia south to zone 3", () => {
    for (const stateCode of ["JY", "SA", "CH", "SC", "TF"]) {
      expect(andreaniZoneFor({ postalCode: 9410, stateCode })).toBe("ZONE_3");
    }
  });

  it("returns null for an unknown province", () => {
    expect(andreaniZoneFor({ postalCode: 1425, stateCode: "XX" })).toBeNull();
  });
});

describe("andreaniFallbackPrice", () => {
  it("adds 21% IVA to the home delivery price of the bracket", () => {
    // Zona 1, hasta 0,5 kg: $10.061,71 + IVA
    expect(andreaniFallbackPrice({ service: "HOME", zone: "ZONE_1", weightGrams: 400 })).toBe(12175);
  });

  it("uses the branch table for branch delivery", () => {
    // Sucursal, zona 2, de 1 a 2 kg: $8.983,97 + IVA
    expect(andreaniFallbackPrice({ service: "BRANCH", zone: "ZONE_2", weightGrams: 1500 })).toBe(10871);
  });

  it("treats the bracket upper bound as inclusive", () => {
    // Domicilio, local, hasta 1 kg: $8.749,96 + IVA
    expect(andreaniFallbackPrice({ service: "HOME", zone: "LOCAL", weightGrams: 1000 })).toBe(10587);
  });

  it("returns null above 50 kg", () => {
    expect(andreaniFallbackPrice({ service: "HOME", zone: "ZONE_3", weightGrams: 50_001 })).toBeNull();
  });
});
