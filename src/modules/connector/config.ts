/**
 * Conector con el sistema de gestión (contrato v1 en el repo del sistema: docs/conector.md).
 * Todo queda apagado hasta que `CONNECTOR_ENABLED=true` y estén la clave compartida y la dirección del sistema.
 */
export function connectorSecret(): string | null {
  const s = process.env.CONNECTOR_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

export function connectorSystemUrl(): string | null {
  const u = process.env.CONNECTOR_SYSTEM_URL?.trim().replace(/\/+$/, "");
  return u || null;
}

/** El stock y los precios los maneja el sistema: el admin no los edita a mano. */
export function connectorEnabled(): boolean {
  return process.env.CONNECTOR_ENABLED === "true" && connectorSecret() !== null;
}

export const CONNECTOR_API = "/api/connector/v1";
