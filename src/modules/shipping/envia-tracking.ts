import type { EnviaStatusClass } from "@/lib/envia-webhook";

type OrderStatusValue = "PENDING" | "PAID" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | string;
type TrackingClass = EnviaStatusClass;

export interface TrackingPlan {
  nextStatus: "SHIPPED" | "DELIVERED" | null;
  notify: "shipped" | "delivered" | "admin" | null;
}

const NOTHING: TrackingPlan = { nextStatus: null, notify: null };

/** Qué hacer con la orden ante un estado de seguimiento de Andreani. */
export function planTrackingUpdate(current: OrderStatusValue, tracking: TrackingClass): TrackingPlan {
  const isActive = current === "PAID" || current === "PROCESSING" || current === "SHIPPED";
  if (!isActive) return NOTHING;

  if (tracking === "IN_TRANSIT") {
    return current === "SHIPPED" ? NOTHING : { nextStatus: "SHIPPED", notify: "shipped" };
  }
  if (tracking === "DELIVERED") return { nextStatus: "DELIVERED", notify: "delivered" };
  if (tracking === "PROBLEM") return { nextStatus: null, notify: "admin" };
  return NOTHING;
}
