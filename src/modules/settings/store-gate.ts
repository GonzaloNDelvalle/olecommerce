/**
 * Reglas puras del modo "Próximamente" (sin base ni Next), para el proxy y los tests.
 */

/** Respuesta del checkout si alguien intenta comprar con la tienda cerrada. */
export const STORE_CLOSED_MESSAGE =
  "La tienda todavía no está abierta al público. ¡Muy pronto vas a poder comprar!";

/** Página que ve el público mientras la tienda está cerrada. */
export const COMING_SOON_PATH = "/proximamente";

/**
 * Rutas que siguen abiertas con la tienda cerrada: la propia página de aviso y
 * el ingreso (la dueña tiene que poder iniciar sesión y recuperar su clave).
 */
const ALWAYS_OPEN_PREFIXES = [
  COMING_SOON_PATH,
  "/login",
  "/recuperar-contrasena",
  "/restablecer-contrasena",
  "/verificar-email",
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * ¿Esta ruta de la tienda se tapa con "Próximamente" cuando está cerrada?
 * El panel, la API (webhooks de Mercado Pago, conector, cron, login) y los
 * archivos estáticos nunca se tapan.
 */
export function isGatedStorePath(pathname: string): boolean {
  if (matchesPrefix(pathname, "/admin") || matchesPrefix(pathname, "/api")) return false;
  if (pathname.startsWith("/_next/")) return false;
  return !ALWAYS_OPEN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

/** Con la tienda cerrada, solo una cuenta ADMIN ve y compra. */
export function canUseStore(storeOpen: boolean, role: string | null | undefined): boolean {
  return storeOpen || role === "ADMIN";
}
