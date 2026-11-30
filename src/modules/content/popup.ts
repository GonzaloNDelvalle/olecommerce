import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { CACHE_TAGS } from "@/lib/cache-tags";

/** Pop-up de suscripción de la portada (se edita en /admin/cupones). */
export interface PopupDTO {
  enabled: boolean;
  imageUrl: string | null;
  title: string;
  text: string;
  buttonLabel: string;
}

const DEFAULT_POPUP: PopupDTO = {
  enabled: true,
  imageUrl: null,
  title: "Sumate a OL.",
  text: "Suscribite y enterate antes que nadie de los nuevos lanzamientos.",
  buttonLabel: "Suscribirme",
};

export async function readPopup(): Promise<PopupDTO> {
  try {
    const row = await db.popup.findUnique({ where: { id: 1 } });
    if (!row) return DEFAULT_POPUP;
    return {
      enabled: row.enabled,
      imageUrl: row.imageUrl,
      title: row.title,
      text: row.text,
      buttonLabel: row.buttonLabel,
    };
  } catch (error) {
    // P2021: la tabla todavía no existe (migración sin aplicar): sin pop-up
    if ((error as { code?: string } | null)?.code !== "P2021") throw error;
    return { ...DEFAULT_POPUP, enabled: false };
  }
}

export async function getPopup(): Promise<PopupDTO> {
  "use cache";
  cacheLife("days");
  cacheTag(CACHE_TAGS.siteContent);
  return readPopup();
}
