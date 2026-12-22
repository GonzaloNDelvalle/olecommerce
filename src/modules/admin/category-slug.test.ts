import { describe, expect, it } from "vitest";
import { categorySlugCandidates } from "./category-slug";

describe("categorySlugCandidates", () => {
  it("una categoría principal solo usa su propio slug", () => {
    expect(categorySlugCandidates("short")).toEqual(["short"]);
    expect(categorySlugCandidates("short", null)).toEqual(["short"]);
  });

  it("una subcategoría prueba su slug y después el de la principal como prefijo", () => {
    expect(categorySlugCandidates("short", "denim")).toEqual(["short", "denim-short"]);
  });

  it("no repite el prefijo si el nombre ya lo trae", () => {
    expect(categorySlugCandidates("denim-short", "denim")).toEqual(["denim-short"]);
    expect(categorySlugCandidates("denim", "denim")).toEqual(["denim"]);
  });

  it("sin slug no hay candidatos", () => {
    expect(categorySlugCandidates("", "denim")).toEqual([]);
  });
});
