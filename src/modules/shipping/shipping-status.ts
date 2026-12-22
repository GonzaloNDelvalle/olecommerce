/** Estados propios (no de Envia) que bloquean la compra o cancelación de etiquetas. */
export const SHIPPING_LOCK = {
  CREATING: "Creating",
  REVIEW: "Review",
  CANCELING: "Canceling",
} as const;

export function isShippingLocked(status: string | null): boolean {
  return status === SHIPPING_LOCK.CREATING || status === SHIPPING_LOCK.REVIEW;
}

/** Estados del catálogo de Envia (en inglés) → texto para el admin y la clienta. */
const LABELS: Record<string, string> = {
  Creating: "Creando etiqueta…",
  Review: "Revisar en Envia: no se sabe si la etiqueta se creó",
  Canceling: "Cancelando etiqueta…",
  Created: "Etiqueta creada, falta despachar",
  Pending: "Pendiente",
  "Picked Up": "Retirado por Andreani",
  Shipped: "En camino",
  "Partially Shipped": "En camino (parcial)",
  "Out for Delivery": "En reparto",
  "Pickup at Office": "Listo para retirar en sucursal",
  Redirected: "Redirigido",
  Delayed: "Demorado",
  "1 delivery attempt": "1 intento de entrega",
  "2 delivery attempts": "2 intentos de entrega",
  "3 delivery attempts": "3 intentos de entrega",
  "Delivery Attempt": "Intento de entrega",
  Delivered: "Entregado",
  "Partially Delivered": "Entregado (parcial)",
  Canceled: "Cancelado",
  Lost: "Perdido",
  Returned: "Devuelto",
  "Delivered at Origin": "Devuelto al origen",
  Damaged: "Dañado",
  "Return problem": "Problema en la devolución",
  "Address error": "Error en la dirección",
  Undeliverable: "No se pudo entregar",
  Rejected: "Rechazado",
};

export function describeShippingStatus(status: string): string {
  return LABELS[status] ?? status;
}
