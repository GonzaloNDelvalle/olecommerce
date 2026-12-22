import { describe, expect, it } from "vitest";
import { planTrackingUpdate } from "@/modules/shipping/envia-tracking";

describe("planTrackingUpdate", () => {
  it("marks a paid order as shipped and notifies the customer", () => {
    expect(planTrackingUpdate("PAID", "IN_TRANSIT")).toEqual({ nextStatus: "SHIPPED", notify: "shipped" });
    expect(planTrackingUpdate("PROCESSING", "IN_TRANSIT")).toEqual({ nextStatus: "SHIPPED", notify: "shipped" });
  });

  it("does not resend the shipped email for an order already shipped", () => {
    expect(planTrackingUpdate("SHIPPED", "IN_TRANSIT")).toEqual({ nextStatus: null, notify: null });
  });

  it("marks shipped or paid orders as delivered", () => {
    expect(planTrackingUpdate("SHIPPED", "DELIVERED")).toEqual({ nextStatus: "DELIVERED", notify: "delivered" });
    expect(planTrackingUpdate("PAID", "DELIVERED")).toEqual({ nextStatus: "DELIVERED", notify: "delivered" });
  });

  it("ignores repeated delivered events", () => {
    expect(planTrackingUpdate("DELIVERED", "DELIVERED")).toEqual({ nextStatus: null, notify: null });
  });

  it("alerts the admin on problems without changing the order", () => {
    expect(planTrackingUpdate("SHIPPED", "PROBLEM")).toEqual({ nextStatus: null, notify: "admin" });
  });

  it("never touches cancelled or pending orders", () => {
    expect(planTrackingUpdate("CANCELLED", "DELIVERED")).toEqual({ nextStatus: null, notify: null });
    expect(planTrackingUpdate("PENDING", "IN_TRANSIT")).toEqual({ nextStatus: null, notify: null });
  });

  it("only records informational statuses", () => {
    expect(planTrackingUpdate("SHIPPED", "INFO")).toEqual({ nextStatus: null, notify: null });
  });
});
