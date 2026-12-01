import { describe, expect, it } from "vitest";
import { displayableImageUrl, isHeicFile, optimizedVideoUrl } from "@/lib/media";

const BASE = "https://res.cloudinary.com/demo";

describe("optimizedVideoUrl", () => {
  it("convierte un MOV subido a MP4 H.264 con el ancho de cada versión", () => {
    const url = `${BASE}/video/upload/v123/olecommerce/site/hero/clip.mov`;
    expect(optimizedVideoUrl(url, "desktop")).toBe(
      `${BASE}/video/upload/c_limit,w_1920,q_auto:good,vc_h264,ac_none/v123/olecommerce/site/hero/clip.mp4`
    );
    expect(optimizedVideoUrl(url, "mobile")).toContain("w_1080");
  });

  it("no toca videos externos ni URLs ya transformadas", () => {
    const external = "https://assets.mixkit.co/videos/1/1-720.mp4";
    expect(optimizedVideoUrl(external, "desktop")).toBe(external);
    const transformed = optimizedVideoUrl(`${BASE}/video/upload/v1/a.mp4`, "desktop");
    expect(optimizedVideoUrl(transformed, "mobile")).toBe(transformed);
  });
});

describe("displayableImageUrl", () => {
  it("convierte HEIC a JPG de alta calidad", () => {
    expect(displayableImageUrl(`${BASE}/image/upload/v1/products/IMG_1.heic`)).toBe(
      `${BASE}/image/upload/f_jpg,q_95/v1/products/IMG_1.jpg`
    );
  });

  it("deja igual el resto de los formatos", () => {
    const jpg = `${BASE}/image/upload/v1/products/foto.jpg`;
    expect(displayableImageUrl(jpg)).toBe(jpg);
  });
});

describe("isHeicFile", () => {
  it("reconoce HEIC por tipo o por extensión", () => {
    expect(isHeicFile({ name: "a", type: "image/heic" })).toBe(true);
    expect(isHeicFile({ name: "IMG_2.HEIC", type: "" })).toBe(true);
    expect(isHeicFile({ name: "a.jpg", type: "image/jpeg" })).toBe(false);
  });
});
