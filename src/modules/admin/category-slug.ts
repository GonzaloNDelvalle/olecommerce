/**
 * Identificadores (slug) que se prueban, en orden, al crear una categoría. El slug es único en toda la tienda,
 * así que una subcategoría cuyo nombre ya usa otra categoría (p. ej. "Short" dentro de "Denim" cuando ya existe
 * la principal "Short") toma el de su principal como prefijo: "denim-short".
 */
export function categorySlugCandidates(baseSlug: string, parentSlug?: string | null): string[] {
  if (!baseSlug) return [];
  if (!parentSlug || baseSlug === parentSlug || baseSlug.startsWith(`${parentSlug}-`)) return [baseSlug];
  return [baseSlug, `${parentSlug}-${baseSlug}`.slice(0, 120)];
}
