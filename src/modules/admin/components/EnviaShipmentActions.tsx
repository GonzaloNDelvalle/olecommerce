"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, PackagePlus, Unlock, XCircle } from "lucide-react";
import {
  cancelEnviaShipmentForOrder,
  createEnviaShipmentForOrder,
  releaseEnviaShipmentLock,
} from "@/modules/admin/actions/admin-shipping.actions";
import type { AdminOrderMutationResult } from "@/modules/admin/actions/admin-orders.actions";

type Props = {
  orderId: string;
  orderNumber: number;
  /** true = la orden ya tiene etiqueta en Envia (se ofrece cancelarla). */
  hasShipment: boolean;
  /** true = compra trabada o en revisión: hay que revisar el panel de Envia antes de reintentar. */
  isLocked: boolean;
};

/** Crear o cancelar la etiqueta de Andreani en Envia desde el detalle de la orden. */
export function EnviaShipmentActions({ orderId, orderNumber, hasShipment, isLocked }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<AdminOrderMutationResult | null>(null);

  function run(confirmText: string, action: (id: string) => Promise<AdminOrderMutationResult>) {
    if (!window.confirm(confirmText)) return;
    setResult(null);
    startTransition(async () => {
      const outcome = await action(orderId);
      setResult(outcome);
      if (outcome.success) router.refresh();
    });
  }

  const handleCreate = () =>
    run(
      `¿Crear el envío de la Orden #${orderNumber} en Envia?\n\nSe compra la etiqueta de Andreani y se descuenta de tu saldo de Envia. La clienta todavía no recibe ningún aviso.`,
      createEnviaShipmentForOrder,
    );
  const handleCancel = () =>
    run(
      `¿Cancelar la etiqueta de la Orden #${orderNumber}?\n\nSolo se puede si Andreani todavía no retiró el paquete. Envia devuelve el costo a tu saldo.`,
      cancelEnviaShipmentForOrder,
    );

  const handleRelease = () =>
    run(
      `¿Ya revisaste en el panel de Envia que la etiqueta de la orden OL-${orderNumber} NO se creó?\n\nSi se creó y la liberás, al volver a crear el envío se compra otra.`,
      releaseEnviaShipmentLock,
    );

  return (
    <div className="flex flex-col items-end gap-2">
      {isLocked && !hasShipment ? (
        <>
          <p className="max-w-xs text-right text-xs text-amber-800">
            No sabemos si la etiqueta se creó. Buscá OL-{orderNumber} en el panel de Envia antes de seguir.
          </p>
          <button
            type="button"
            onClick={handleRelease}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-amber-900 shadow-2xs transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
            {isPending ? "Liberando..." : "No se creó: liberar"}
          </button>
        </>
      ) : hasShipment ? (
        <button
          type="button"
          onClick={handleCancel}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-stone-700 shadow-2xs transition-colors hover:border-red-300 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
          {isPending ? "Cancelando..." : "Cancelar etiqueta"}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleCreate}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-full border border-chocolate bg-white px-4 py-2.5 text-[13px] font-semibold text-chocolate shadow-2xs transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackagePlus className="h-4 w-4" />}
          {isPending ? "Creando envío..." : "Crear envío en Envia"}
        </button>
      )}
      {result && !result.success && (
        <p role="alert" className="flex max-w-sm items-start gap-1.5 text-right text-xs font-medium text-red-600">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
          {result.error}
        </p>
      )}
      {result?.success && (
        <p role="status" className="flex max-w-sm items-start gap-1.5 text-right text-xs font-medium text-emerald-700">
          <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" />
          {result.message}
        </p>
      )}
    </div>
  );
}
