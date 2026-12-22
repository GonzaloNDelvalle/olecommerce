import type { CategoryNode } from "@/modules/products/category-tree";

export interface CategoryGroup {
  title: string;
  items: CategoryNode[];
}

/**
 * Columnas del menú «Productos». Es solo presentación: no cambia las categorías
 * (las manda el sistema de gestión). Se reconocen por nombre; el orden de cada
 * lista es el orden en el menú.
 */
const MENU_GROUPS = [
  { title: "Arriba", names: ["tops", "blusas", "camisas", "remeras", "musculosas", "bodys", "buzos", "abrigos"] },
  { title: "Abajo", names: ["pantalones", "denim", "shorts", "polleras", "minis"] },
  { title: "Conjuntos y más", names: ["vestidos", "sets", "sastreria", "bikinis"] },
  { title: "Accesorios", names: ["accesorios"] },
];

/** Donde caen las categorías nuevas hasta que se les asigne una columna. */
const OTHERS_TITLE = "Otros";

const normalize = (name: string) =>
  name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export function groupCategories(categories: CategoryNode[]): CategoryGroup[] {
  const known = new Set(MENU_GROUPS.flatMap((group) => group.names));
  const groups = MENU_GROUPS.map(({ title, names }) => ({
    title,
    items: names.flatMap((name) => categories.filter((c) => normalize(c.name) === name)),
  }));
  const others = categories.filter((c) => !known.has(normalize(c.name)));
  return [...groups, { title: OTHERS_TITLE, items: others }].filter((group) => group.items.length > 0);
}
