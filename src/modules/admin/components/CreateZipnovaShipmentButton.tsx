"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, PackagePlus } from "lucide-react";
import { createZipnovaShipmentForOrder } from "@/modules/admin/actions/admin-orders.actions";

export function CreateZipnovaShipmentButton({ orderId, orderNumber }: { orderId: string; orderNumber: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleCreate() {
    const confirmed = window.confirm(
      `¿Crear el envío de la Orden #${orderNumber} en Zipnova?\
\
Se contrata el transporte más barato y se descuenta el costo de tu saldo de Zipnova. La clienta todavía no recibe ningún aviso.`,
    );
    if (!confirmed) return;

    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await createZipnovaShipmentForOrder(orderId);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setSuccess(result.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleCreate}
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-full border border-chocolate bg-white px-4 py-2.5 text-[13px] font-semibold text-chocolate shadow-2xs transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackagePlus className="h-4 w-4" />}
        {isPending ? "Creando envío..." : "Crear envío en Zipnova"}
      </button>
      {error && (
        <p className="flex max-w-sm items-center gap-1.5 text-right text-xs font-medium text-red-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
      {success && (
        <p className="flex max-w-sm items-center gap-1.5 text-right text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {success}
        </p>
      )}
    </div>
  );
}
