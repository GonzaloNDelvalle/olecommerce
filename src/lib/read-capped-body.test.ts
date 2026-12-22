import { describe, expect, it } from "vitest";
import { readCappedBody } from "./read-capped-body";

function chunkedRequest(chunks: string[]): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Request("https://example.test/hook", { method: "POST", body: stream, duplex: "half" } as RequestInit);
}

describe("readCappedBody", () => {
  it("returns the text when the body fits the limit", async () => {
    await expect(readCappedBody(chunkedRequest(["{\"a\":", "1}"]), 64)).resolves.toBe("{\"a\":1}");
  });

  it("returns null as soon as a chunked body passes the limit", async () => {
    await expect(readCappedBody(chunkedRequest(["x".repeat(40), "y".repeat(40)]), 64)).resolves.toBeNull();
  });

  it("counts bytes, not characters", async () => {
    await expect(readCappedBody(chunkedRequest(["ñ".repeat(33)]), 64)).resolves.toBeNull();
  });

  it("returns an empty string for a request without body", async () => {
    await expect(readCappedBody(new Request("https://example.test/hook", { method: "POST" }), 64)).resolves.toBe("");
  });
});
