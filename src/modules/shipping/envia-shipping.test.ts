import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnviaRate } from "@/lib/envia";

vi.mock("@/lib/envia", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/envia")>();
  return { ...actual, getEnviaConfig: vi.fn(), geocodeZipcode: vi.fn(), rateEnvia: vi.fn() };
});

const envia = await import("@/lib/envia");
const { pickAndreaniServices, quoteEnvia, quoteMethod } = await import("@/modules/shipping/envia-shipping");

const rate = (service: string, totalPrice: number): EnviaRate => ({
  carrier: "andreani",
  service,
  serviceDescription: service,
  totalPrice,
  deliveryEstimate: null,
});

describe("pickAndreaniServices", () => {
  it("separates branch delivery from home delivery", () => {
    const picked = pickAndreaniServices([rate("ground", 12000), rate("sucursal", 9000), rate("express", 15000)]);
    expect(picked.home?.service).toBe("ground");
    expect(picked.branch?.service).toBe("sucursal");
  });

  it("ignores options without price", () => {
    expect(pickAndreaniServices([rate("ground", 0)]).home).toBeNull();
  });
});

describe("quoteEnvia", () => {
  beforeEach(() => {
    vi.mocked(envia.getEnviaConfig).mockReturnValue({
      token: "t",
      shipBaseUrl: "https://api-test.envia.com",
      queriesBaseUrl: "https://queries.test.envia.com",
      origin: {} as never,
    });
    vi.mocked(envia.geocodeZipcode).mockResolvedValue({ stateCode: "CB", city: "Córdoba" });
    vi.mocked(envia.rateEnvia).mockResolvedValue([rate("ground", 12000), rate("sucursal", 9000)]);
  });

  afterEach(() => vi.clearAllMocks());

  it("geocodes the CP, rates the bag and returns both services", async () => {
    const quote = await quoteEnvia({ postalCode: "X5000ABC", lines: [{ weightGrams: 300, quantity: 2 }], declaredValue: 40000 });

    expect(envia.rateEnvia).toHaveBeenCalledWith(expect.anything(), {
      destination: { postalCode: "5000", city: "Córdoba", state: "CB" },
      bag: { weightGrams: 620, lengthCm: 30, widthCm: 25, heightCm: 6, garments: 2 },
      declaredValue: 40000,
    });
    expect(quote).toMatchObject({ postalCode: 5000, stateCode: "CB", weightGrams: 620 });
    expect(quote?.home?.totalPrice).toBe(12000);
    expect(quote?.branch?.totalPrice).toBe(9000);
  });

  it("keeps the province for the tariff when Envia rating fails", async () => {
    vi.mocked(envia.rateEnvia).mockRejectedValue(new envia.EnviaError("caído"));
    const quote = await quoteEnvia({ postalCode: "5000", lines: [{ weightGrams: 300, quantity: 1 }], declaredValue: 1 });
    expect(quote).toMatchObject({ stateCode: "CB", home: null, branch: null });
  });

  it("falls back to the checkout province when geocoding fails", async () => {
    vi.mocked(envia.geocodeZipcode).mockRejectedValue(new envia.EnviaError("caído"));
    const quote = await quoteEnvia({
      postalCode: "5000",
      province: "Córdoba",
      lines: [{ weightGrams: 300, quantity: 1 }],
      declaredValue: 1,
    });
    expect(quote).toMatchObject({ stateCode: "CB", home: null, branch: null });
    expect(envia.rateEnvia).not.toHaveBeenCalled();
  });

  it("returns null for an invalid CP", async () => {
    await expect(quoteEnvia({ postalCode: "abc", lines: [{ weightGrams: 1, quantity: 1 }], declaredValue: 1 })).resolves.toBeNull();
  });
});

describe("quoteMethod", () => {
  const base = { price: 5000, freeShippingThreshold: 100000, rateTable: null };
  const params = { postalCode: "5000", weightGrams: 0, subtotal: 20000 };
  const live = { postalCode: 5000, stateCode: "CB", weightGrams: 620, home: rate("ground", 12000.4), branch: rate("sucursal", 9000) };

  it("charges the live Envia price for home delivery", () => {
    expect(quoteMethod({ ...base, provider: "ENVIA", type: "HOME_DELIVERY" }, params, live)).toEqual({
      available: true,
      cost: 12000,
      zoneName: "Andreani",
    });
  });

  it("charges the live branch price for branch delivery", () => {
    expect(quoteMethod({ ...base, provider: "ENVIA", type: "CARRIER_BRANCH" }, params, live)).toMatchObject({ cost: 9000 });
  });

  it("respects free shipping", () => {
    expect(
      quoteMethod({ ...base, provider: "ENVIA", type: "HOME_DELIVERY" }, { ...params, subtotal: 150000 }, live),
    ).toMatchObject({ cost: 0 });
  });

  it("uses the Andreani tariff when there is no live price", () => {
    const offline = { ...live, home: null, branch: null };
    // Domicilio, zona 1 (CB), hasta 1 kg: 10.061,71 + IVA
    expect(quoteMethod({ ...base, provider: "ENVIA", type: "HOME_DELIVERY" }, params, offline)).toEqual({
      available: true,
      cost: 12175,
      zoneName: "Andreani (tarifario)",
    });
  });

  it("falls back to the method's own price without any Envia data", () => {
    expect(quoteMethod({ ...base, provider: "ENVIA", type: "HOME_DELIVERY" }, params, null)).toMatchObject({ cost: 5000 });
  });

  it("ignores Envia for manual methods", () => {
    expect(quoteMethod({ ...base, provider: "MANUAL", type: "HOME_DELIVERY" }, params, live)).toMatchObject({ cost: 5000 });
  });
});
