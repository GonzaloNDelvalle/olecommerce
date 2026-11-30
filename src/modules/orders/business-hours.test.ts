import { describe, expect, it } from "vitest";
import { addBusinessHours } from "@/modules/orders/business-hours";

// Horas escritas en hora de Argentina (-03:00)
const at = (value: string) => new Date(`${value}-03:00`);

describe("addBusinessHours", () => {
  it("en la semana suma las horas corridas", () => {
    // lunes 30/11/2026 10:00 -> martes 10:00
    expect(addBusinessHours(at("2026-11-30T10:00:00"), 24)).toEqual(at("2026-12-01T10:00:00"));
  });

  it("salta el fin de semana", () => {
    // viernes 15:00 -> lunes 15:00
    expect(addBusinessHours(at("2026-11-27T15:00:00"), 24)).toEqual(at("2026-11-30T15:00:00"));
  });

  it("si se compra el fin de semana, empieza a contar el lunes", () => {
    // sábado 12:00 -> martes 00:00
    expect(addBusinessHours(at("2026-11-28T12:00:00"), 24)).toEqual(at("2026-12-01T00:00:00"));
  });
});
