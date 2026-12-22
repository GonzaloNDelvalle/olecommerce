import { describe, expect, it } from "vitest";
import type { CategoryNode } from "@/modules/products/category-tree";
import { groupCategories } from "@/modules/products/menu-groups";

const cat = (name: string): CategoryNode => ({
  id: name,
  name,
  slug: name,
  description: null,
  imageUrl: null,
  coverImageUrl: null,
  parentId: null,
  productsCount: 1,
  children: [],
});

const summary = (names: string[]) =>
  groupCategories(names.map(cat)).map((g) => [g.title, g.items.map((i) => i.name)]);

describe("groupCategories", () => {
  it("agrupa por tipo de prenda y respeta el orden del menú, no el alfabético", () => {
    expect(summary(["Blusas", "Pantalones", "Tops", "Vestidos"])).toEqual([
      ["Arriba", ["Tops", "Blusas"]],
      ["Abajo", ["Pantalones"]],
      ["Conjuntos y más", ["Vestidos"]],
    ]);
  });

  it("ignora mayúsculas y acentos al reconocer una categoría", () => {
    expect(summary(["SASTRERIA"])).toEqual([["Conjuntos y más", ["SASTRERIA"]]]);
  });

  it("manda a «Otros» las categorías que no conoce", () => {
    expect(summary(["Medias", "Tops"])).toEqual([
      ["Arriba", ["Tops"]],
      ["Otros", ["Medias"]],
    ]);
  });

  it("conserva las subcategorías junto a su principal", () => {
    const denim = { ...cat("Denim"), children: [cat("Shorts")] };
    expect(groupCategories([denim])[0].items[0].children.map((c) => c.name)).toEqual(["Shorts"]);
  });

  it("no devuelve grupos vacíos", () => {
    expect(groupCategories([])).toEqual([]);
  });
});
