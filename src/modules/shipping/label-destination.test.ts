import { describe, expect, it } from "vitest";
import { buildLabelDestination } from "@/modules/shipping/label-destination";

const contact = { email: "ana@test.com", document: "30111222" };

describe("buildLabelDestination", () => {
  it("builds a home delivery destination with the Envia state code", () => {
    const result = buildLabelDestination(
      "HOME_DELIVERY",
      {
        recipient: "Ana Pérez",
        phone: "1144444444",
        street: "Av. Alvear",
        number: "1850",
        apartment: "3 A",
        postalCode: "X5000ABC",
        city: "Córdoba",
        state: "Córdoba",
      },
      contact,
    );
    expect(result).toEqual({
      ok: true,
      destination: {
        name: "Ana Pérez",
        email: "ana@test.com",
        phone: "1144444444",
        street: "Av. Alvear",
        number: "1850",
        reference: "3 A",
        city: "Córdoba",
        state: "CB",
        postalCode: "5000",
        identificationNumber: "30111222",
        branchCode: null,
      },
    });
  });

  it("uses the branch address for branch delivery", () => {
    const result = buildLabelDestination(
      "CARRIER_BRANCH",
      {
        recipient: "Ana Pérez",
        phone: "1144444444",
        postalCode: "1842",
        state: "Buenos Aires",
        branch: { code: "10009", name: "MONTE GRANDE", address: "x", street: "Bv. Buenos Aires", number: "311", city: "Monte Grande", state: "BA", postalCode: "1842" },
      },
      contact,
    );
    expect(result).toMatchObject({
      ok: true,
      destination: { street: "Bv. Buenos Aires", number: "311", city: "Monte Grande", state: "BA", postalCode: "1842", branchCode: "10009" },
    });
  });

  it("fails when the home address is incomplete", () => {
    const result = buildLabelDestination("HOME_DELIVERY", { recipient: "Ana", state: "Córdoba", postalCode: "5000" }, contact);
    expect(result.ok).toBe(false);
  });

  it("fails for branch delivery without a branch", () => {
    const result = buildLabelDestination("CARRIER_BRANCH", { recipient: "Ana", state: "Córdoba", postalCode: "5000" }, contact);
    expect(result).toEqual({ ok: false, error: "La orden no tiene sucursal de Andreani elegida." });
  });

  it("rejects pickup orders", () => {
    expect(buildLabelDestination("PICKUP", {}, contact).ok).toBe(false);
  });
});
