"use client";

import { useState, useTransition } from "react";
import { Loader2, Lock, Store } from "lucide-react";
import { setAdminStoreOpen } from "@/modules/admin/actions/admin-settings.actions";
import type { StoreAccessState } from "@/modules/settings/store-access";
import {
  AdminNotice,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
} from "@/modules/admin/components/AdminUi";

/**
 * Interruptor "Tienda abierta / cerrada". Cerrada: el público ve la página
 * Próximamente y no puede comprar; las cuentas ADMIN ven la tienda completa.
 */
export function StoreAccessCard({ initial }: { initial: StoreAccessState }) {
  const [open, setOpen] = useState(initial.open);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !open;
    if (
      !next &&
      !window.confirm(
        "¿Cerrar la tienda? El público va a ver Próximamente y no va a poder comprar. Vos vas a seguir viéndola completa."
      )
    ) {
      return;
    }
    setResult(null);
    startTransition(async () => {
      const response = await setAdminStoreOpen(next);
      if (response.success) {
        setOpen(next);
        setResult({ tone: "success", text: `${response.message} Puede tardar unos segundos en verse.` });
      } else {
        setResult({ tone: "error", text: response.error });
      }
    });
  }

  return (
    <section
      aria-labelledby="store-access-title"
      className="rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              open ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {open ? <Store className="h-5 w-5" aria-hidden="true" /> : <Lock className="h-5 w-5" aria-hidden="true" />}
          </div>
          <div>
            <h2 id="store-access-title" className="text-sm font-semibold text-ink">
              {open ? "Tienda abierta" : "Tienda cerrada (Próximamente)"}
            </h2>
            <p className="mt-1 max-w-xl text-xs text-stone-500">
              {open
                ? "Cualquiera puede ver los productos y comprar."
                : "El público ve Próximamente y no puede comprar. Vos, con tu cuenta de admin, ves la tienda tal cual va a quedar."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={toggle}
          disabled={pending || !initial.available}
          className={`min-h-11 ${open ? adminSecondaryButtonClass : adminPrimaryButtonClass}`}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {open ? "Cerrar la tienda" : "Abrir la tienda"}
        </button>
      </div>

      {!initial.available && (
        <div className="mt-4">
          <AdminNotice tone="warning">
            Falta actualizar la base de datos para usar este interruptor. Mientras tanto la tienda sigue abierta.
          </AdminNotice>
        </div>
      )}
      {result && (
        <div className="mt-4">
          <AdminNotice tone={result.tone}>{result.text}</AdminNotice>
        </div>
      )}
    </section>
  );
}
