/** Imagen para compartir cuando una sección no tiene foto propia. */
export const DEFAULT_OG_IMAGE = "/opengraph-image";

// Por debajo de esto, un texto cargado en el admin no describe nada ("nnnn")
const MIN_DESCRIPTION_LENGTH = 40;

/** Descripción para buscadores: la cargada en el admin si alcanza; si no, la automática. */
export function seoDescription(custom: string | null | undefined, fallback: string): string {
  const text = custom?.replace(/\s+/g, " ").trim() ?? "";
  return text.length >= MIN_DESCRIPTION_LENGTH ? text.slice(0, 155) : fallback;
}

/** Quita parámetros de rastreo de un enlace de perfil (ej. los que agrega Instagram). */
export function cleanProfileUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}
