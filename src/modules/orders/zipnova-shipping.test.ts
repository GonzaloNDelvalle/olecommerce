import { describe, expect, it } from "vitest";
import type { ZipnovaQuoteOption } from "@/lib/zipnova";
import { buildZipnovaItems, pickCheapestHomeDelivery, quoteMethod } from "@/modules/orders/zipnova-shipping";

const option = (over: Partial<ZipnovaQuoteOption>): ZipnovaQuoteOption => ({
  carrierId: 1,
  carrierName: "Andesmar",
  serviceCode: "standard_delivery",
  logisticType: "xd_dropoff",
  price: 17000,
  estimatedDelivery: null,
  selectable: true,
  ...over,
});

describe("pickCheapestHomeDelivery", () => {
  it("elige la opción a domicilio más barata", () => {
    const best = pickCheapestHomeDelivery([option({ price: 20000 }), option({ carrierId: 2, carrierName: "Urbano", price: 17500 })]);
    expect(best?.carrierName).toBe("Urbano");
  });

  it("ignora retiro en sucursal y opciones no seleccionables", () => {
    const best = pickCheapestHomeDelivery([
      option({ serviceCode: "pickup_point", price: 100 }),
      option({ selectable: false, price: 200 }),
      option({ price: 9000 }),
    ]);
    expect(best?.price).toBe(9000);
  });

  it("devuelve null si no hay opciones", () => {
    expect(pickCheapestHomeDelivery([option({ serviceCode: "pickup_point" })])).toBeNull();
  });
});

describe("buildZipnovaItems", () => {
  it("genera una unidad por prenda y completa medidas y peso faltantes", () => {
    const items = buildZipnovaItems([
      { productName: "Remera", quantity: 2, weightGrams: 0, lengthCm: null, widthCm: null, heightCm: null },
      { productName: "Campera", quantity: 1, weightGrams: 900, lengthCm: 50.4, widthCm: 40, heightCm: 12 },
    ]);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ weightGrams: 500, lengthCm: 30, widthCm: 25, heightCm: 5 });
    expect(items[2]).toMatchObject({ weightGrams: 900, lengthCm: 50, widthCm: 40, heightCm: 12 });
  });
});

describe("quoteMethod", () => {
  const rule = { price: 5000, freeShippingThreshold: 100000, rateTable: null, provider: "ZIPNOVA" as const };
  const params = { postalCode: "5000", weightGrams: 0, subtotal: 50000 };

  it("cobra el costo completo de Zipnova a la clienta", () => {
    expect(quoteMethod(rule, params, option({ price: 17331.4 }))).toMatchObject({ available: true, cost: 17331 });
  });

  it("es gratis al llegar al monto de envío gratis", () => {
    expect(quoteMethod(rule, { ...params, subtotal: 100000 }, option({}))).toMatchObject({ available: true, cost: 0 });
  });

  it("si Zipnova no cotiza, usa el precio de respaldo del método", () => {
    expect(quoteMethod(rule, params, null)).toMatchObject({ available: true, cost: 5000 });
  });

  it("un método manual ignora a Zipnova", () => {
    expect(quoteMethod({ ...rule, provider: "MANUAL" }, params, option({}))).toMatchObject({ cost: 5000 });
  });
});
