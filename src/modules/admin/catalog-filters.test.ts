import { describe, expect, it } from "vitest";
import { ProductStatus } from "@prisma/client";
import { adminCatalogHref, parseAdminCatalogFilters } from "./catalog-filters";

describe("parseAdminCatalogFilters", () => {
  it("defaults to active products, no search, first page", () => {
    expect(parseAdminCatalogFilters({})).toEqual({
      tab: "activos",
      status: ProductStatus.ACTIVE,
      query: "",
      page: 1,
    });
  });

  it("maps each tab slug to its status", () => {
    expect(parseAdminCatalogFilters({ estado: "borradores" }).status).toBe(ProductStatus.DRAFT);
    expect(parseAdminCatalogFilters({ estado: "archivados" }).status).toBe(ProductStatus.ARCHIVED);
    expect(parseAdminCatalogFilters({ estado: "ARCHIVADOS" }).status).toBe(ProductStatus.ARCHIVED);
  });

  it("falls back to active on an unknown tab", () => {
    expect(parseAdminCatalogFilters({ estado: "todos" }).tab).toBe("activos");
  });

  it("trims and caps the search", () => {
    expect(parseAdminCatalogFilters({ q: "  blazer  " }).query).toBe("blazer");
    expect(parseAdminCatalogFilters({ q: "x".repeat(300) }).query).toHaveLength(100);
  });

  it("ignores invalid pages", () => {
    expect(parseAdminCatalogFilters({ pagina: "3" }).page).toBe(3);
    expect(parseAdminCatalogFilters({ pagina: "0" }).page).toBe(1);
    expect(parseAdminCatalogFilters({ pagina: "-2" }).page).toBe(1);
    expect(parseAdminCatalogFilters({ pagina: "abc" }).page).toBe(1);
  });

  it("takes the first value of repeated params", () => {
    expect(parseAdminCatalogFilters({ estado: ["borradores", "archivados"] }).tab).toBe("borradores");
  });
});

describe("adminCatalogHref", () => {
  it("omits defaults", () => {
    expect(adminCatalogHref({ tab: "activos" })).toBe("/admin/productos");
    expect(adminCatalogHref({ tab: "activos", page: 1 })).toBe("/admin/productos");
  });

  it("keeps tab, search and page", () => {
    expect(adminCatalogHref({ tab: "borradores", query: "vestido rojo", page: 2 })).toBe(
      "/admin/productos?estado=borradores&q=vestido+rojo&pagina=2"
    );
  });
});
