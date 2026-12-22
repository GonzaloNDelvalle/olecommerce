"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, MapPin } from "lucide-react";
import { listBranchesForPostalCode, type BranchOptionsResult } from "@/modules/orders/shipping-quote.actions";
import { parsePostalCode } from "@/modules/orders/shipping-rates";

type Props = {
  postalCode: string | undefined;
  value: string | undefined;
  onChange: (branchCode: string) => void;
  error?: string;
};

type Loaded = { code: number; result: BranchOptionsResult | null };

/** Lista de sucursales de Andreani del CP para el envío a sucursal. */
export function BranchPicker({ postalCode, value, onChange, error }: Props) {
  const code = parsePostalCode(postalCode);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (code === null) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      let result: BranchOptionsResult | null = null;
      try {
        result = await listBranchesForPostalCode(String(code));
      } catch (err) {
        console.error("[checkout] No se pudieron cargar las sucursales:", err);
      }
      if (!cancelled) setLoaded({ code, result });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, attempt]);

  const current = loaded && loaded.code === code ? loaded.result : undefined;
  const isLoading = code !== null && current === undefined;
  const failure = current === null ? "No pudimos cargar las sucursales." : current && !current.success ? current.error : null;
  const branches = current?.success ? current.branches : [];

  return (
    <fieldset aria-describedby={error ? "branchCode-error" : undefined}>
      <legend className="block text-[13px] font-semibold text-ink">Sucursal de Andreani donde retirás *</legend>

      {code === null && <p className="mt-2 text-sm text-stone-600">Ingresá tu código postal para ver las sucursales cercanas.</p>}

      {isLoading && (
        <p className="mt-2 flex items-center gap-2 text-sm text-stone-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Buscando sucursales…
        </p>
      )}

      {failure && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-brick">
          <span>{failure}</span>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="pressable inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
          >
            Reintentar
          </button>
        </div>
      )}

      {current?.success && branches.length === 0 && (
        <p className="mt-2 text-sm text-stone-600">No encontramos sucursales de Andreani para este código postal. Elegí envío a domicilio.</p>
      )}

      {branches.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {branches.map((branch) => {
            const isSelected = value === branch.code;
            return (
              <button
                key={branch.code}
                type="button"
                onClick={() => onChange(branch.code)}
                aria-pressed={isSelected}
                className={`flex min-w-0 cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 text-left transition-[border-color,box-shadow] duration-150 ${
                  isSelected
                    ? "border-ink bg-white shadow-[0_0_0_1px_var(--color-ink)]"
                    : "border-stone-200 bg-white hover:border-stone-400"
                }`}
              >
                <span className="flex min-w-0 gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold break-words text-ink">{branch.name}</span>
                    <span className="mt-0.5 block text-xs break-words text-stone-600">{branch.address}</span>
                    {branch.distanceKm !== null && (
                      <span className="tabular mt-0.5 block text-xs text-stone-500">
                        a {branch.distanceKm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km
                      </span>
                    )}
                  </span>
                </span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-ink" strokeWidth={1.6} aria-hidden />}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <p id="branchCode-error" className="mt-1.5 text-xs font-normal text-brick">
          {error}
        </p>
      )}
    </fieldset>
  );
}
