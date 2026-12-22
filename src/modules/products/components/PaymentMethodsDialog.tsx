"use client";

import { useRef, useState } from "react";
import { Banknote, ChevronRight, CreditCard, Landmark, Loader2, MapPin, X } from "lucide-react";
import { PAYMENT_LOGOS } from "@/components/layout/payment-logos";
import { CARD_LOGOS, type CardLogo } from "@/modules/products/components/card-logos";
import { getInstallmentPlans } from "@/modules/orders/installments.actions";
import {
  buildPaymentPlans,
  CARD_BRANDS,
  type CardBrandId,
  type InstallmentPlan,
} from "@/modules/orders/installments";
import { applyDiscount } from "@/modules/orders/pricing";
import { formatARS } from "@/lib/format";
import { cn } from "@/lib/cn";

interface PaymentMethodsDialogProps {
  /** Precio de lista del producto (por la cantidad elegida). */
  price: number;
  /** % de descuento por efectivo o transferencia (0 si no está disponible). */
  discount: number;
  /** Total por transferencia / efectivo si la variante tiene precio propio; pisa el % global. */
  transferPrice?: number;
  transferEnabled: boolean;
  storeAddress: string;
}

/** Dibujo de cada tarjeta: Visa y Mastercard son los mismos del pie. */
function cardLogo(id: CardBrandId): CardLogo {
  if (id === "visa" || id === "master") {
    const logo = PAYMENT_LOGOS.find((l) => l.label === (id === "visa" ? "Visa" : "Mastercard"))!;
    return { viewBox: logo.viewBox, className: logo.className, paths: [{ d: logo.path }] };
  }
  return CARD_LOGOS[id];
}

const sectionTitle = "eyebrow border-b border-stone-200 pb-2 text-chocolate";

/**
 * Ventana "Medios de pago": Mercado Pago (con las cuotas, el CFT y la TEA que
 * informa la cuenta) y Efectivo / Transferencia (con su descuento).
 */
export function PaymentMethodsDialog({ price, discount, transferPrice, transferEnabled, storeAddress }: PaymentMethodsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"mp" | "cash">("mp");
  const [card, setCard] = useState<CardBrandId>("visa");
  // Resultados por tarjeta y monto: null = no se pudo consultar
  const [results, setResults] = useState<Record<string, InstallmentPlan[] | null>>({});
  const amount = Math.round(price);
  const key = `${card}-${amount}`;
  const providerPlans = results[key];
  const loading = providerPlans === undefined;
  // De 1 a 3 sin interés siempre; las demás dependen de la respuesta de Mercado Pago
  const plans = buildPaymentPlans(amount, providerPlans ?? []);
  const discounted = transferPrice !== undefined ? Math.min(Math.round(transferPrice), amount) : discount > 0 ? applyDiscount(amount, discount) : amount;
  const off = amount > 0 ? Math.round((1 - discounted / amount) * 100) : 0;

  async function load(brand: CardBrandId) {
    const requestKey = `${brand}-${amount}`;
    if (results[requestKey]) return;
    const result = await getInstallmentPlans({ amount, card: brand });
    setResults((current) => ({ ...current, [requestKey]: result.success ? result.plans : null }));
  }

  function open() {
    dialogRef.current?.showModal();
    void load(card);
  }

  function selectCard(brand: CardBrandId) {
    setCard(brand);
    void load(brand);
  }

  const tabClass = (active: boolean) =>
    cn(
      "pressable inline-flex h-12 items-center gap-2 rounded-full border px-5 text-sm font-bold",
      active ? "border-chocolate bg-chocolate text-paper" : "border-stone-300 bg-white text-ink",
    );

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className="glass-light flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-4 text-left text-[15px] font-semibold text-ink"
      >
        <span className="inline-flex items-center gap-2.5">
          <CreditCard className="size-5" strokeWidth={1.6} aria-hidden="true" />
          Medios de pago
        </span>
        <ChevronRight className="size-5" strokeWidth={1.8} aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="payment-methods-title"
        data-lenis-prevent
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[90svh] w-[min(94vw,720px)] overflow-hidden rounded-3xl bg-paper p-0 text-ink backdrop:bg-ink/45"
      >
        <div className="flex max-h-[90svh] flex-col">
          <div className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-7">
            <h2 id="payment-methods-title" className="display text-[clamp(24px,3vw,34px)]">
              Medios de pago
            </h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Cerrar"
              className="pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white"
            >
              <X className="size-5" strokeWidth={1.6} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2 px-5 pt-4 sm:px-8" role="tablist" aria-label="Forma de pago">
            <button type="button" role="tab" aria-selected={tab === "mp"} onClick={() => setTab("mp")} className={tabClass(tab === "mp")}>
              Mercado Pago
            </button>
            <button type="button" role="tab" aria-selected={tab === "cash"} onClick={() => setTab("cash")} className={tabClass(tab === "cash")}>
              Efectivo / Transferencia
              {off > 0 && (
                <span className="rounded-full bg-cream px-2 py-0.5 text-[11px] text-chocolate">{off}% OFF</span>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8" role="tabpanel">
            {tab === "mp" ? (
              <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-3">
                  <h3 className={sectionTitle}>Tarjetas de crédito</h3>
                  <p className="text-[15px]">
                    Total en 1 pago: <strong className="tabular text-xl">{formatARS(amount)}</strong>
                  </p>
                  <p className="text-sm font-bold">Elegí tu tarjeta para ver las cuotas</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Tarjeta">
                    {CARD_BRANDS.map((brand) => {
                      const logo = cardLogo(brand.id);
                      const active = card === brand.id;
                      return (
                        <button
                          key={brand.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={brand.label}
                          onClick={() => selectCard(brand.id)}
                          className={cn(
                            "pressable inline-flex h-11 min-w-16 items-center justify-center rounded-lg border bg-white px-3 text-stone-600",
                            active ? "border-chocolate text-chocolate shadow-[0_0_0_1px_var(--color-chocolate)]" : "border-stone-300",
                          )}
                        >
                          <svg viewBox={logo.viewBox} className={logo.className} fill="currentColor" aria-hidden="true">
                            {logo.paths.map((path) => (
                              <path key={path.d} d={path.d} transform={path.transform} />
                            ))}
                          </svg>
                        </button>
                      );
                    })}
                  </div>

                  <div aria-live="polite">
                      <ul className="flex flex-col">
                        {plans.map((plan) => (
                          <li
                            key={plan.installments}
                            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-stone-200 px-2 py-3 odd:bg-cream/50 sm:grid-cols-[1.4fr_1fr_auto]"
                          >
                            <span className="col-start-1 row-start-1 text-sm">
                              <strong>{plan.installments}</strong> {plan.installments === 1 ? "cuota" : "cuotas"} de{" "}
                              <strong className="tabular">{formatARS(plan.installmentAmount)}</strong>
                              {plan.installments > 1 && (plan.interestFree ? " sin interés" : " con interés")}
                            </span>
                            <span className="tabular col-span-2 col-start-1 row-start-2 text-xs text-stone-700 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                              {plan.cft && <>CFT: <strong>{plan.cft}</strong></>}
                              {plan.tea && <> | TEA: {plan.tea}</>}
                            </span>
                            <span className="tabular col-start-2 row-start-1 text-sm sm:col-start-3">
                              <strong>Total</strong> {formatARS(plan.totalAmount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    {loading ? (
                      <p className="flex items-center gap-2 py-4 text-sm text-stone-600">
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Consultando más cuotas…
                      </p>
                    ) : !providerPlans ? (
                      <p className="mt-3 bg-cream p-4 text-sm text-stone-700">
                        No pudimos consultar las demás cuotas en este momento. Vas a verlas, con su costo financiero,
                        en Mercado Pago antes de pagar.
                      </p>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-stone-600">
                    En más de 3 cuotas, valores informados por Mercado Pago para la tarjeta elegida; pueden variar según el
                    banco emisor. El envío no está incluido.
                  </p>
                </section>

                <section className="flex flex-col gap-2">
                  <h3 className={sectionTitle}>Débito y dinero en cuenta</h3>
                  <p className="text-[15px]">
                    Total: <strong className="tabular text-xl">{formatARS(amount)}</strong>
                  </p>
                </section>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                <p className="text-[15px]">
                  Total: <strong className="tabular text-2xl">{formatARS(discounted)}</strong>
                  {off > 0 && <span className="ml-2 text-stone-600 line-through">{formatARS(amount)}</span>}
                </p>
                {transferEnabled && (
                  <section className="flex flex-col gap-2">
                    <h3 className={sectionTitle}>Transferencia bancaria</h3>
                    <p className="flex items-start gap-2 text-sm leading-relaxed text-stone-700">
                      <Landmark className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      Al finalizar la compra te mostramos CBU y alias. Reservamos tus prendas por 24 hs hábiles hasta
                      acreditar el pago.
                    </p>
                  </section>
                )}
                <section className="flex flex-col gap-2">
                  <h3 className={sectionTitle}>Efectivo en el local</h3>
                  <p className="flex items-start gap-2 text-sm leading-relaxed text-stone-700">
                    <Banknote className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    Disponible eligiendo retiro en el local. Pagás al retirar; reservamos tus prendas por 24 hs hábiles.
                  </p>
                  {storeAddress && (
                    <p className="flex items-start gap-2 text-sm text-stone-700">
                      <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      {storeAddress}
                    </p>
                  )}
                </section>
              </div>
            )}
          </div>

          <div className="border-t border-stone-200 px-5 py-4 sm:px-8">
            <button type="button" onClick={() => dialogRef.current?.close()} className="text-sm font-semibold underline underline-offset-4">
              Volver al producto
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
