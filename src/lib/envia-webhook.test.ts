import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifyEnviaStatus, parseEnviaTrackingEvent, verifyEnviaWebhook } from "@/lib/envia-webhook";

const secret = "a".repeat(64);
const body = JSON.stringify({
  type: "tracking.simple",
  created_at: "2026-12-22T10:00:00Z",
  data: { shipment_id: 123, trackingNumber: "360000123", carrier_name: "andreani", status: "Delivered", status_description: "Entregado", location: "Córdoba" },
});
const now = 1_766_400_000_000;

function sign(timestamp: string, event = "tracking.simple", raw = body): string {
  return `v1=${createHmac("sha256", secret).update(`${timestamp}.${event}.${raw}`).digest("hex")}`;
}

describe("verifyEnviaWebhook", () => {
  it("accepts a valid signature", () => {
    const ts = String(now - 1000);
    expect(verifyEnviaWebhook({ secret, rawBody: body, event: "tracking.simple", timestamp: ts, signature: sign(ts), now })).toBe(true);
  });

  it("rejects a tampered body", () => {
    const ts = String(now);
    expect(
      verifyEnviaWebhook({ secret, rawBody: body.replace("Delivered", "Lost"), event: "tracking.simple", timestamp: ts, signature: sign(ts), now }),
    ).toBe(false);
  });

  it("rejects a wrong secret, missing headers or malformed signatures", () => {
    const ts = String(now);
    expect(verifyEnviaWebhook({ secret: "b".repeat(64), rawBody: body, event: "tracking.simple", timestamp: ts, signature: sign(ts), now })).toBe(false);
    expect(verifyEnviaWebhook({ secret, rawBody: body, event: "tracking.simple", timestamp: null, signature: sign(ts), now })).toBe(false);
    expect(verifyEnviaWebhook({ secret, rawBody: body, event: "tracking.simple", timestamp: ts, signature: "v1=zz", now })).toBe(false);
    expect(verifyEnviaWebhook({ secret: "", rawBody: body, event: "tracking.simple", timestamp: ts, signature: sign(ts), now })).toBe(false);
  });

  it("accepts timestamps in seconds for the age check", () => {
    const ts = String(Math.floor(now / 1000) - 5);
    expect(verifyEnviaWebhook({ secret, rawBody: body, event: "tracking.simple", timestamp: ts, signature: sign(ts), now })).toBe(true);
  });

  it("rejects deliveries older than 15 minutes", () => {
    const ts = String(now - 16 * 60 * 1000);
    expect(verifyEnviaWebhook({ secret, rawBody: body, event: "tracking.simple", timestamp: ts, signature: sign(ts), now })).toBe(false);
  });
});

describe("parseEnviaTrackingEvent", () => {
  it("reads tracking number and status", () => {
    expect(parseEnviaTrackingEvent(JSON.parse(body))).toEqual({
      trackingNumber: "360000123",
      status: "Delivered",
      description: "Entregado",
      location: "Córdoba",
    });
  });

  it("returns null for other events", () => {
    expect(parseEnviaTrackingEvent({ type: "surcharge", data: {} })).toBeNull();
  });
});

describe("classifyEnviaStatus", () => {
  it.each([
    ["Shipped", "IN_TRANSIT"],
    ["Picked Up", "IN_TRANSIT"],
    ["Out for Delivery", "IN_TRANSIT"],
    ["Delivered", "DELIVERED"],
    ["Address error", "PROBLEM"],
    ["Returned", "PROBLEM"],
    ["Lost", "PROBLEM"],
    ["Canceled", "PROBLEM"],
    ["Created", "INFO"],
    ["Algo nuevo", "INFO"],
  ])("%s → %s", (status, expected) => {
    expect(classifyEnviaStatus(status)).toBe(expected);
  });
});
