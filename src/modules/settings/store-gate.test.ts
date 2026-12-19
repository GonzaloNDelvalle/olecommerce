import { describe, expect, it } from "vitest";
import { canUseStore, isGatedStorePath } from "@/modules/settings/store-gate";

describe("isGatedStorePath", () => {
  it("tapa las páginas de la tienda", () => {
    for (const path of ["/", "/productos", "/productos/remera-x", "/categoria/denim", "/checkout", "/registro", "/mi-cuenta", "/contacto"]) {
      expect(isGatedStorePath(path)).toBe(true);
    }
  });

  it("deja abiertos el panel, la API, el ingreso y la página de aviso", () => {
    for (const path of [
      "/admin",
      "/admin/configuracion",
      "/api/webhooks/mercadopago",
      "/api/connector/v1/stock",
      "/api/cron/connector-outbox",
      "/api/auth/sign-in/email",
      "/login",
      "/recuperar-contrasena",
      "/restablecer-contrasena",
      "/verificar-email",
      "/proximamente",
      "/_next/static/chunk.js",
    ]) {
      expect(isGatedStorePath(path)).toBe(false);
    }
  });

  it("no confunde rutas que solo empiezan igual", () => {
    expect(isGatedStorePath("/administracion")).toBe(true);
    expect(isGatedStorePath("/login-falso")).toBe(true);
  });
});

describe("canUseStore", () => {
  it("abierta: cualquiera", () => {
    expect(canUseStore(true, null)).toBe(true);
    expect(canUseStore(true, "CUSTOMER")).toBe(true);
  });

  it("cerrada: solo ADMIN", () => {
    expect(canUseStore(false, "ADMIN")).toBe(true);
    expect(canUseStore(false, "CUSTOMER")).toBe(false);
    expect(canUseStore(false, undefined)).toBe(false);
  });
});
