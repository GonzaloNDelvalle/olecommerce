"use client";

import { useState } from "react";
import { formatARS } from "@/lib/format";

/**
 * Deslizador de rango de precios (dos perillas). Se aplica al soltar, no en
 * cada paso. En los extremos el filtro se quita.
 */
export function PriceRange({
  bounds,
  min,
  max,
  onChange,
}: {
  bounds: { min: number; max: number };
  min?: string;
  max?: string;
  onChange: (min: string | undefined, max: string | undefined) => void;
}) {
  // Los extremos se redondean al millar para que el recorrido sea cómodo
  const floor = Math.floor(bounds.min / 1000) * 1000;
  const ceil = Math.ceil(bounds.max / 1000) * 1000;
  const clamp = (value: number) => Math.max(floor, Math.min(ceil, value));
  const [low, setLow] = useState(() => (min ? clamp(Number(min)) : floor));
  const [high, setHigh] = useState(() => (max ? clamp(Number(max)) : ceil));
  const step = ceil - floor > 200_000 ? 5000 : 1000;
  const position = (value: number) => ((value - floor) / Math.max(1, ceil - floor)) * 100;

  function commit() {
    const nextMin = low > floor ? String(low) : undefined;
    const nextMax = high < ceil ? String(high) : undefined;
    if (nextMin !== min || nextMax !== max) onChange(nextMin, nextMax);
  }

  const events = { onPointerUp: commit, onTouchEnd: commit, onKeyUp: commit, onBlur: commit };

  return (
    <div className="flex flex-col gap-3">
      <p className="tabular flex justify-between text-[15px] font-semibold text-ink">
        <span>{formatARS(low)}</span>
        <span>{formatARS(high)}</span>
      </p>
      {/* data-lenis-prevent y touch-none: arrastrar no mueve la página ni cierra el panel */}
      <div className="relative h-8 touch-none" data-lenis-prevent onPointerDownCapture={(e) => e.stopPropagation()}>
        <span aria-hidden="true" className="absolute top-1/2 right-0 left-0 h-1.5 -translate-y-1/2 rounded-full bg-stone-200" />
        <span
          aria-hidden="true"
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-chocolate"
          style={{ left: `${position(low)}%`, right: `${100 - position(high)}%` }}
        />
        <input
          type="range"
          className="price-range"
          aria-label="Precio mínimo"
          aria-valuetext={formatARS(low)}
          min={floor}
          max={ceil}
          step={step}
          value={low}
          onChange={(e) => setLow(Math.min(Number(e.target.value), high - step))}
          // Con las dos perillas juntas a la derecha, la de mínimo queda arriba
          style={{ zIndex: position(low) > 90 ? 2 : 1 }}
          {...events}
        />
        <input
          type="range"
          className="price-range"
          aria-label="Precio máximo"
          aria-valuetext={formatARS(high)}
          min={floor}
          max={ceil}
          step={step}
          value={high}
          onChange={(e) => setHigh(Math.max(Number(e.target.value), low + step))}
          style={{ zIndex: 1 }}
          {...events}
        />
      </div>
    </div>
  );
}
