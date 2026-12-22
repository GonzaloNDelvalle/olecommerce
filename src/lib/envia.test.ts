import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelEnviaLabel,
  EnviaError,
  generateEnviaLabel,
  geocodeZipcode,
  getEnviaConfig,
  listEnviaBranches,
  rateEnvia,
  type EnviaConfig,
} from "@/lib/envia";

const config: EnviaConfig = {
  token: "test-token",
  shipBaseUrl: "https://api-test.envia.com",
  queriesBaseUrl: "https://queries.test.envia.com",
  origin: {
    name: "OL",
    company: "OL",
    email: "hola@ol.test",
    phone: "1155555555",
    street: "Leandro N. Alem",
    number: "657",
    reference: "Local 2",
    city: "Monte Grande",
    state: "BA",
    postalCode: "1842",
  },
};

const bag = { weightGrams: 620, lengthCm: 30, widthCm: 25, heightCm: 6, garments: 2 };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function lastCall(): { url: string; init: RequestInit; body: Record<string, unknown> } {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  return { url: String(url), init: init ?? {}, body };
}

describe("getEnviaConfig", () => {
  it("returns null without token", () => {
    vi.stubEnv("ENVIA_API_TOKEN", "");
    expect(getEnviaConfig()).toBeNull();
  });

  it("uses the sandbox hosts unless ENVIA_ENV is production", () => {
    vi.stubEnv("ENVIA_API_TOKEN", "abc");
    vi.stubEnv("ENVIA_ENV", "");
    expect(getEnviaConfig()?.shipBaseUrl).toBe("https://api-test.envia.com");
    vi.stubEnv("ENVIA_ENV", "production");
    expect(getEnviaConfig()?.shipBaseUrl).toBe("https://api.envia.com");
    expect(getEnviaConfig()?.queriesBaseUrl).toBe("https://queries.envia.com");
  });

  it("defaults the origin to the Monte Grande store", () => {
    vi.stubEnv("ENVIA_API_TOKEN", "abc");
    expect(getEnviaConfig()?.origin).toMatchObject({ city: "Monte Grande", state: "BA", postalCode: "1842" });
  });
});

describe("geocodeZipcode", () => {
  it("returns the Envia state code and locality", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse([{ locality: "Córdoba", state: { name: "Córdoba", code: { "2digit": "CB" } } }]),
    );
    await expect(geocodeZipcode("5000")).resolves.toEqual({ stateCode: "CB", city: "Córdoba" });
    expect(lastCall().url).toBe("https://geocodes.envia.com/zipcode/AR/5000");
  });

  it("returns null for an unknown zipcode", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await expect(geocodeZipcode("0000")).resolves.toBeNull();
  });
});

describe("rateEnvia", () => {
  it("sends a bag as a box in kg/cm with bearer auth and parses the rates", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        meta: "rate",
        data: [
          { carrier: "andreani", service: "ground", serviceDescription: "Estándar", totalPrice: 12000.5, currency: "ARS", deliveryEstimate: "2-4 días" },
          { carrier: "andreani", service: "sucursal", serviceDescription: "A sucursal", totalPrice: "9000", currency: "ARS", deliveryEstimate: "3-5 días" },
        ],
      }),
    );

    const rates = await rateEnvia(config, {
      destination: { postalCode: "5000", city: "Córdoba", state: "CB" },
      bag,
      declaredValue: 50000,
    });

    const { url, init, body } = lastCall();
    expect(url).toBe("https://api-test.envia.com/ship/rate/");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    expect(body.shipment).toEqual({ carrier: "andreani", type: 1 });
    expect(body.packages).toEqual([
      {
        type: "box",
        content: "Indumentaria",
        amount: 1,
        declaredValue: 50000,
        weight: 0.62,
        weightUnit: "KG",
        lengthUnit: "CM",
        dimensions: { length: 30, width: 25, height: 6 },
      },
    ]);
    expect(body.destination).toMatchObject({ country: "AR", postalCode: "5000", city: "Córdoba", state: "CB" });
    expect(body.settings).toEqual({ currency: "ARS" });
    expect(rates).toEqual([
      { carrier: "andreani", service: "ground", serviceDescription: "Estándar", totalPrice: 12000.5, deliveryEstimate: "2-4 días" },
      { carrier: "andreani", service: "sucursal", serviceDescription: "A sucursal", totalPrice: 9000, deliveryEstimate: "3-5 días" },
    ]);
  });

  it("throws a readable EnviaError with the API message", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ meta: "error", error: { code: 1129, description: "Invalid Option", message: "Código postal inválido" } }, 400),
    );
    await expect(
      rateEnvia(config, { destination: { postalCode: "1", city: "X", state: "BA" }, bag, declaredValue: 1 }),
    ).rejects.toThrow(new EnviaError("Envia (400): Código postal inválido"));
  });

  it("throws EnviaError on a 200 with an HTML body", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>oops</html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    await expect(
      rateEnvia(config, { destination: { postalCode: "5000", city: "C", state: "CB" }, bag, declaredValue: 1 }),
    ).rejects.toBeInstanceOf(EnviaError);
  });

  it("wraps network failures", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(
      rateEnvia(config, { destination: { postalCode: "5000", city: "C", state: "CB" }, bag, declaredValue: 1 }),
    ).rejects.toThrow("No se pudo conectar con Envia.");
  });

  it("marks only definitive API rejections as certain", async () => {
    const rate = () => rateEnvia(config, { destination: { postalCode: "5000", city: "C", state: "CB" }, bag, declaredValue: 1 });
    fetchMock.mockResolvedValueOnce(jsonResponse({ meta: "error", error: { message: "CP inválido" } }, 400));
    await expect(rate()).rejects.toMatchObject({ uncertain: false });
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: "boom" } }, 502));
    await expect(rate()).rejects.toMatchObject({ uncertain: true });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(rate()).rejects.toMatchObject({ uncertain: true });
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    await expect(rate()).rejects.toMatchObject({ uncertain: true });
  });
});

describe("listEnviaBranches", () => {
  it("returns only branches that deliver to customers", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse([
        {
          branch_code: "10009",
          reference: "MONTE GRANDE (BV BUENOS AIRES)",
          address: { street: "Bv. Buenos Aires", number: "311", city: "Monte Grande", state: "BA", postalCode: "1842", delivery: true },
          distance: 0.8,
        },
        {
          branch_code: "999",
          reference: "SOLO ADMISION",
          address: { street: "X", number: "", city: "Y", state: "BA", postalCode: "1842", delivery: false },
        },
      ]),
    );

    const branches = await listEnviaBranches(config, "1842");

    expect(lastCall().url).toBe("https://queries.test.envia.com/branches/andreani/AR?zipcode=1842&type=2");
    expect(branches).toEqual([
      {
        code: "10009",
        name: "MONTE GRANDE (BV BUENOS AIRES)",
        address: "Bv. Buenos Aires 311, Monte Grande",
        street: "Bv. Buenos Aires",
        number: "311",
        city: "Monte Grande",
        state: "BA",
        postalCode: "1842",
        distanceKm: 0.8,
      },
    ]);
  });
});

describe("generateEnviaLabel", () => {
  const input = {
    orderReference: "OL-1001",
    service: "sucursal",
    declaredValue: 50000,
    bag,
    destination: {
      name: "Ana Pérez",
      email: "ana@test.com",
      phone: "1144444444",
      street: "Bv. Buenos Aires",
      number: "311",
      reference: null,
      city: "Monte Grande",
      state: "BA",
      postalCode: "1842",
      identificationNumber: "30111222",
      branchCode: "10009",
    },
  };

  it("posts the label request and returns tracking data", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        meta: "generate",
        data: [
          {
            carrier: "andreani",
            service: "sucursal",
            shipmentId: 123,
            trackingNumber: "360000123",
            trackUrl: "https://envia.com/rastreo?label=360000123",
            label: "https://files.envia.com/labels/360000123.pdf",
            totalPrice: 9100,
            currency: "ARS",
          },
        ],
      }),
    );

    const label = await generateEnviaLabel(config, input);

    const { url, body } = lastCall();
    expect(url).toBe("https://api-test.envia.com/ship/generate/");
    expect(body.shipment).toEqual({ carrier: "andreani", service: "sucursal", type: 1, orderReference: "OL-1001" });
    expect(body.settings).toEqual({ printFormat: "PDF", printSize: "PAPER_4X6", currency: "ARS" });
    expect(body.destination).toMatchObject({ branchCode: "10009", identificationNumber: "30111222", country: "AR" });
    expect(body.origin).toMatchObject({ street: "Leandro N. Alem", number: "657", postalCode: "1842" });
    expect(label).toEqual({
      shipmentId: 123,
      carrier: "andreani",
      service: "sucursal",
      trackingNumber: "360000123",
      trackUrl: "https://envia.com/rastreo?label=360000123",
      labelUrl: "https://files.envia.com/labels/360000123.pdf",
      totalPrice: 9100,
    });
  });

  it("drops label and tracking URLs that are not https", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        meta: "generate",
        data: [{ shipmentId: 1, trackingNumber: "3600", trackUrl: "javascript:alert(1)", label: "http://files.envia.com/x.pdf" }],
      }),
    );
    const label = await generateEnviaLabel(config, input);
    expect(label.trackUrl).toBeNull();
    expect(label.labelUrl).toBeNull();
  });

  it("flags a 200 without tracking number as uncertain (the label may exist)", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ meta: "generate", data: [] }));
    await expect(generateEnviaLabel(config, input)).rejects.toMatchObject({ uncertain: true });
  });

  it("omits branchCode for home delivery", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ meta: "generate", data: [{ carrier: "andreani", service: "ground", shipmentId: 1, trackingNumber: "1", trackUrl: "u", label: "l", totalPrice: 1 }] }),
    );
    await generateEnviaLabel(config, { ...input, service: "ground", destination: { ...input.destination, branchCode: null } });
    expect(lastCall().body.destination).not.toHaveProperty("branchCode");
  });
});

describe("cancelEnviaLabel", () => {
  it("posts carrier and tracking number", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ meta: "cancel", data: [{ trackingNumber: "360000123", balanceReturned: 1 }] }));
    await cancelEnviaLabel(config, "360000123");
    const { url, body } = lastCall();
    expect(url).toBe("https://api-test.envia.com/ship/cancel/");
    expect(body).toEqual({ carrier: "andreani", trackingNumber: "360000123" });
  });
});
