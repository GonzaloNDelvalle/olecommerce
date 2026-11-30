"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { saveAdminPopup } from "@/modules/admin/actions/admin-coupons.actions";
import type { PopupDTO } from "@/modules/content/popup";
import { SingleImageDropzone } from "@/modules/admin/components/ImageDropzone";
import {
  AdminCard,
  AdminNotice,
  adminInputClass,
  adminLabelClass,
  adminPrimaryButtonClass,
} from "@/modules/admin/components/AdminUi";

export function PopupForm({ initial }: { initial: PopupDTO }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const set = <K extends keyof PopupDTO>(key: K, value: PopupDTO[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveAdminPopup(values);
      setMessage(
        result.success ? { tone: "success", text: result.message } : { tone: "error", text: result.error }
      );
      if (result.success) router.refresh();
    });
  }

  return (
    <AdminCard
      title="Pop-up de la portada"
      description="Aparece al entrar a la portada y permite suscribirse. Cerrado, no vuelve a salir en la misma visita; a quien se suscribe no se le muestra más."
    >
      {message && <AdminNotice tone={message.tone}>{message.text}</AdminNotice>}
      <label className="mt-2 inline-flex items-center gap-2 text-sm text-stone-700">
        <input
          type="checkbox"
          checked={values.enabled}
          onChange={(e) => set("enabled", e.target.checked)}
          className="h-4 w-4 rounded border-stone-300"
        />
        Mostrar el pop-up
      </label>
      <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-[220px_minmax(0,1fr)]">
        <SingleImageDropzone
          label="Imagen"
          helperText="Vertical, ej: 900 × 1100 px"
          subfolder="hero"
          value={values.imageUrl ?? ""}
          onChange={(url) => set("imageUrl", url || null)}
        />
        <div className="space-y-4">
          <div>
            <label htmlFor="popup-admin-title" className={adminLabelClass}>
              Título
            </label>
            <input id="popup-admin-title" maxLength={120} value={values.title} onChange={(e) => set("title", e.target.value)} className={`mt-1.5 ${adminInputClass}`} />
          </div>
          <div>
            <label htmlFor="popup-admin-text" className={adminLabelClass}>
              Texto
            </label>
            <textarea id="popup-admin-text" rows={3} maxLength={300} value={values.text} onChange={(e) => set("text", e.target.value)} className={`mt-1.5 ${adminInputClass}`} />
          </div>
          <div>
            <label htmlFor="popup-admin-button" className={adminLabelClass}>
              Texto del botón
            </label>
            <input id="popup-admin-button" maxLength={40} value={values.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)} className={`mt-1.5 ${adminInputClass}`} />
          </div>
        </div>
      </div>
      <button type="button" onClick={save} disabled={isPending} className={`mt-6 ${adminPrimaryButtonClass}`}>
        {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        Publicar pop-up
      </button>
    </AdminCard>
  );
}
