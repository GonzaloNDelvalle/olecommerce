/**
 * Formatos y URLs de Cloudinary para fotos y videos (sirve en cliente y
 * servidor). Pensado para archivos de iPhone: fotos HEIC y videos MOV/HEVC,
 * que no todos los navegadores pueden mostrar tal como salen del teléfono.
 */

export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
];

const HEIC_EXTENSION = /\.(heic|heif)$/i;

export function isHeicFile(file: { name: string; type: string }): boolean {
  // Windows a veces no informa el tipo de los .heic: se mira también la extensión
  return /^image\/hei[cf]$/i.test(file.type) || HEIC_EXTENSION.test(file.name);
}

export type VideoVariant = "desktop" | "mobile";

/**
 * MP4 H.264 (se reproduce en todos los navegadores), con el ancho limitado y
 * sin audio porque los videos de la tienda van siempre en silencio.
 */
export const VIDEO_TRANSFORMATIONS: Record<VideoVariant, string> = {
  desktop: "c_limit,w_1920,q_auto:good,vc_h264,ac_none",
  mobile: "c_limit,w_1080,q_auto:good,vc_h264,ac_none",
};

/** Foto HEIC convertida a JPG de alta calidad */
const HEIC_TRANSFORMATION = "f_jpg,q_95";

/**
 * Aplica una transformación a una URL de Cloudinary recién subida
 * (`/<tipo>/upload/v123/...`). Cualquier otra URL, incluida una ya
 * transformada, se devuelve igual.
 */
function transformCloudinaryUrl(
  url: string,
  resource: "image" | "video",
  transformation: string,
  extension: string
): string {
  const marker = `/${resource}/upload/`;
  if (!url.startsWith("https://res.cloudinary.com/")) return url;
  const [base, path, ...rest] = url.split(marker);
  if (!path || rest.length > 0 || !/^v\d+\//.test(path)) return url;
  const withExtension = `${path.replace(/\.[a-z0-9]+$/i, "")}.${extension}`;
  return `${base}${marker}${transformation}/${withExtension}`;
}

export function optimizedVideoUrl(url: string, variant: VideoVariant): string {
  return transformCloudinaryUrl(url, "video", VIDEO_TRANSFORMATIONS[variant], "mp4");
}

/** Las fotos HEIC se guardan como JPG; el resto no se modifica. */
export function displayableImageUrl(url: string): string {
  if (!HEIC_EXTENSION.test(url)) return url;
  return transformCloudinaryUrl(url, "image", HEIC_TRANSFORMATION, "jpg");
}
