"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Truck, X, Loader2, AlertCircle, Check } from "lucide-react";
import { dispatchAdminOrder } from "@/modules/admin/actions/admin-orders.actions";

interface DispatchOrderModalButtonProps {
  orderId: string;
  orderNumber: number;
  /** Datos ya cargados (por ejemplo, los del envío creado en Zipnova). */
  defaultCarrier?: string | null;
  defaultTrackingCode?: string | null;
}

const CARRIER_OPTIONS = [
  "Andreani",
  "Correo Argentino",
  "Envío Propio",
] as const;

export function DispatchOrderModalButton({
  orderId,
  orderNumber,
  defaultCarrier,
  defaultTrackingCode,
}: DispatchOrderModalButtonProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [carrier, setCarrier] = useState<string>(defaultCarrier ?? "Andreani");
  const [trackingCode, setTrackingCode] = useState<string>(defaultTrackingCode ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const carrierOptions: readonly string[] =
    defaultCarrier && !(CARRIER_OPTIONS as readonly string[]).includes(defaultCarrier)
      ? [defaultCarrier, ...CARRIER_OPTIONS]
      : CARRIER_OPTIONS;

  function handleOpen() {
    setErrorMessage(null);
    setIsOpen(true);
  }

  function handleClose() {
    if (isPending) return;
    setIsOpen(false);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);

    if (!trackingCode.trim()) {
      setErrorMessage("Ingresá el código de seguimiento del envío.");
      return;
    }

    startTransition(async () => {
      const result = await dispatchAdminOrder(orderId, {
        carrier,
        trackingCode: trackingCode.trim(),
      });

      if (!result.success) {
        setErrorMessage(result.error);
        return;
      }

      setIsOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-espresso"
      >
        <Truck className="h-3.5 w-3.5" />
        <span>Despachar Pedido</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`dispatch-modal-title-${orderId}`}
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={handleClose}
              className="fixed inset-0 bg-espresso/50 backdrop-blur-xs"
              aria-hidden="true"
            />

            {/* Modal Minimalista con Bordes Rectos */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 text-ink shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between border-b border-stone-200 pb-4">
                <div>
                  <p className="text-xs font-semibold text-chocolate ">
                    Logística &amp; Despacho • Orden #{orderNumber}
                  </p>
                  <h2
                    id={`dispatch-modal-title-${orderId}`}
                    className="mt-1 display text-2xl text-ink"
                  >
                    Despachar Pedido
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Cerrar modal"
                  className="rounded-xl p-1 text-stone-400 transition-colors hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-6">
                {errorMessage && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Selector Rápido de Empresa de Envío */}
                <div>
                  <label className="block text-xs font-semibold text-stone-600 ">
                    1. Empresa de Envío *
                  </label>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {carrierOptions.map((option) => {
                      const isSelected = carrier === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setCarrier(option)}
                          className={`flex items-center justify-between rounded-full border px-3 py-2.5 text-left text-[13px] transition-colors ${
 isSelected
 ? "border-chocolate bg-ink font-medium text-paper"
 : "border-stone-200 bg-white font-normal text-stone-700 hover:border-chocolate"
 }`}
                        >
                          <span>{option}</span>
                          {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Código de Seguimiento */}
                <div>
                  <label
                    htmlFor={`tracking-code-${orderId}`}
                    className="block text-xs font-semibold text-stone-600 "
                  >
                    2. Código de Seguimiento *
                  </label>
                  <input
                    id={`tracking-code-${orderId}`}
                    type="text"
                    required
                    value={trackingCode}
                    onChange={(e) => setTrackingCode(e.target.value)}
                    placeholder="Ej: 360001294857120 o CD123456789AR"
                    className="mt-2 w-full rounded-none border border-stone-300 bg-stone-50 px-3.5 py-2.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-stone-400 focus:border-chocolate focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] font-light text-stone-500">
                    Al confirmar, la clienta recibirá automáticamente el correo{" "}
                    <strong className="font-medium text-stone-800">
                      &ldquo;Tu paquete está en viaje&rdquo;
                    </strong>{" "}
                    con este número de guía.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-stone-200 pt-5">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={isPending}
                    className="rounded-full border border-stone-300 bg-white px-5 py-2.5 text-[13px] font-medium text-stone-700 transition-colors hover:border-chocolate hover:text-ink disabled:opacity-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-2 rounded-xl bg-ink px-6 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-espresso disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Despachando...</span>
                      </>
                    ) : (
                      <>
                        <Truck className="h-3.5 w-3.5" />
                        <span>Confirmar Despacho</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
