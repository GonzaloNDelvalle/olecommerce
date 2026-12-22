"use client";

import { previewCoupon } from "@/modules/coupons/coupon.actions";
import { couponAmount } from "@/modules/coupons/coupon-rules";
import type { ValidCoupon } from "@/modules/coupons/coupon-service";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Loader2,
  ArrowLeft,
  ShoppingBag,
  Check,
} from "lucide-react";
import { quoteShippingForCart, type ShippingQuotesResult } from "@/modules/orders/shipping-quote.actions";
import {
  QUOTE_UNAVAILABLE_MESSAGES,
  parsePostalCode,
  quoteShipping,
  type ShippingQuote,
} from "@/modules/orders/shipping-rates";
import { currentQuotes, shippingPriceLabel, usableQuotes } from "@/modules/orders/shipping-label";
import { authClient } from "@/lib/auth-client";
import { INTEREST_FREE_INSTALLMENTS } from "@/modules/orders/installments";
import { useCartStore } from "@/store/cart.store";
import {
  ARGENTINA_PROVINCES,
  checkoutFormSchema,
  type CheckoutFormValues,
} from "@/modules/orders/schemas/checkout.schema";
import { processCheckoutOrder } from "@/modules/orders/checkout.actions";
import { BranchPicker } from "@/modules/orders/components/BranchPicker";
import {
  computeOrderTotals,
  isShippingAvailableFor,
  transferSavingsFor,
  type ShippingRule,
} from "@/modules/orders/pricing";

export interface CheckoutFormProps {
  shippingMethods: ShippingRule[];
  bankTransfer: { enabled: boolean; discountPercentage: number };
  showroomAddress: string | null;
}

const DEFAULT_PROVINCE = "Ciudad Autónoma de Buenos Aires";

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const inputMinimalClass =
  "mt-1.5 h-[52px] w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-ink placeholder:text-stone-500 transition-[border-color,box-shadow] duration-150 focus:border-ink focus:outline-none aria-[invalid=true]:border-brick aria-[invalid=true]:shadow-[0_0_0_3px_rgba(158,59,46,0.12)] scroll-mb-40 lg:scroll-mb-0";

const labelMinimalClass =
  "block text-[13px] font-semibold text-ink";

export function CheckoutForm({
  shippingMethods,
  bankTransfer,
  showroomAddress,
}: CheckoutFormProps) {
  const router = useRouter();
  // false en el servidor y durante la hidratación; true ya en el cliente (el carrito vive en localStorage)
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const serverErrorRef = useRef<HTMLDivElement>(null);
  // La barra fija permite confirmar desde cualquier punto: el aviso se trae a la vista
  useEffect(() => {
    if (!serverError) return;
    serverErrorRef.current?.scrollIntoView({ block: "center" });
    serverErrorRef.current?.focus({ preventScroll: true });
  }, [serverError]);
  const initialMethod =
    shippingMethods.find((m) => isShippingAvailableFor(m, DEFAULT_PROVINCE)) ??
    null;

  const items = useCartStore((state) => state.items);
  const getSubtotal = useCartStore((state) => state.getSubtotal);
  const clearCart = useCartStore((state) => state.clearCart);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: {
      email: "",
      firstName: "",
      lastName: "",
      documentNumber: "",
      phone: "",
      street: "",
      number: "",
      apartment: "",
      postalCode: "",
      city: "",
      branchCode: "",
      state: DEFAULT_PROVINCE,
      notes: "",
      shippingMethodId: initialMethod?.id ?? "",
      deliveryType: initialMethod?.type ?? "HOME_DELIVERY",
      paymentMethod: "MERCADOPAGO",
    },
  });

  // Clienta con sesión: se precargan sus datos (sin pisar lo que ya escribió)
  const { data: sessionData } = authClient.useSession();
  const sessionUser = sessionData?.user ?? null;
  const prefilled = useRef(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showCoupon, setShowCoupon] = useState(false);

  useEffect(() => {
    if (!sessionUser || prefilled.current) return;
    prefilled.current = true;
    const fill = (name: "email" | "firstName" | "lastName" | "documentNumber" | "phone", value?: string | null) => {
      if (value && !getValues(name)) setValue(name, value);
    };
    fill("email", sessionUser.email);
    fill("firstName", sessionUser.firstName);
    fill("lastName", sessionUser.lastName);
    fill("documentNumber", sessionUser.documentNumber);
    fill("phone", sessionUser.phone);
  }, [sessionUser, getValues, setValue]);

  const selectedPaymentMethod = useWatch({ control, name: "paymentMethod" });
  const selectedProvince = useWatch({ control, name: "state" });
  const selectedShippingMethodId = useWatch({ control, name: "shippingMethodId" });
  const postalCode = useWatch({ control, name: "postalCode" });

  const branchCode = useWatch({ control, name: "branchCode" });

  // Cotización por CP (métodos con tabla de tarifas o Andreani en vivo vía Envia)
  const needsQuote = (m: ShippingRule) => Boolean(m.rateTable) || m.provider === "ENVIA";
  const hasRateTables = shippingMethods.some(needsQuote);
  const [quoted, setQuoted] = useState<{ key: string; quotes: ShippingQuotesResult | null } | null>(null);
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const quoteKey = `${parsePostalCode(postalCode) ?? ""}|${items.map((i) => `${i.variantId}x${i.quantity}`).join(",")}|${quoteAttempt}`;

  const wantsQuote = hasRateTables && parsePostalCode(postalCode) !== null && items.length > 0;
  const isQuoting = wantsQuote && quoted?.key !== quoteKey;
  const quoteFailed = wantsQuote && !isQuoting && quoted?.quotes === null;

  useEffect(() => {
    const code = parsePostalCode(postalCode);
    if (!hasRateTables || code === null || items.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      let quotes: ShippingQuotesResult | null = null;
      try {
        quotes = usableQuotes(
          await quoteShippingForCart({
            postalCode: String(code),
            items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          }),
        );
      } catch (error) {
        console.error("[checkout] No se pudo cotizar el envío:", error);
      }
      if (!cancelled) setQuoted({ key: quoteKey, quotes });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // quoteKey resume CP + carrito: evita recotizar en cada render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, hasRateTables]);

  function quoteFor(method: ShippingRule, subtotalValue: number): ShippingQuote {
    if (!needsQuote(method)) {
      return quoteShipping(method, { postalCode: null, weightGrams: 0, subtotal: subtotalValue });
    }
    const quote = wantsQuote ? currentQuotes(quoted, quoteKey)?.[method.id] : undefined;
    return quote ?? { available: false, reason: "postal_code_required" };
  }

  const availableMethods = shippingMethods.filter((method) =>
    isShippingAvailableFor(method, selectedProvince)
  );
  const selectedMethod =
    availableMethods.find((m) => m.id === selectedShippingMethodId) ?? null;
  const needsAddress = selectedMethod?.type !== "PICKUP";
  const isBranchDelivery = selectedMethod?.type === "CARRIER_BRANCH";

  function selectShippingMethod(method: ShippingRule) {
    // El efectivo es solo para retiro: al pasar a envío se vuelve a Mercado Pago
    if (method.type !== "PICKUP" && selectedPaymentMethod === "CASH") {
      setValue("paymentMethod", "MERCADOPAGO", { shouldValidate: true });
    }
    setValue("shippingMethodId", method.id, { shouldValidate: true });
    setValue("deliveryType", method.type, { shouldValidate: false });
  }

  // Al cambiar de provincia, si el método elegido no llega ahí, se elige el primero disponible
  function handleProvinceChange(province: string) {
    const stillAvailable = shippingMethods.find(
      (m) =>
        m.id === selectedShippingMethodId && isShippingAvailableFor(m, province)
    );
    if (stillAvailable) return;
    const next = shippingMethods.find((m) => isShippingAvailableFor(m, province));
    if (next?.type !== "PICKUP" && selectedPaymentMethod === "CASH") {
      setValue("paymentMethod", "MERCADOPAGO", { shouldValidate: true });
    }
    setValue("shippingMethodId", next?.id ?? "", { shouldValidate: true });
    setValue("deliveryType", next?.type ?? "HOME_DELIVERY");
  }

  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<ValidCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  async function applyCoupon() {
    if (!couponInput.trim()) return;
    setCouponError(null);
    setCheckingCoupon(true);
    const result = await previewCoupon({ code: couponInput, subtotal: Math.round(getSubtotal()) });
    setCheckingCoupon(false);
    if (result.success) setCoupon(result.coupon);
    else setCouponError(result.error);
  }

  function removeCoupon() {
    setCoupon(null);
    setCouponInput("");
    setCouponError(null);
  }

  /** Marca el campo con error y lo vincula con su mensaje. */
  const errorProps = (name: keyof CheckoutFormValues) =>
    errors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : {};

  async function onSubmit(values: CheckoutFormValues) {
    setServerError(null);

    if (items.length === 0) {
      setServerError("Tu carrito está vacío.");
      return;
    }

    let response: Awaited<ReturnType<typeof processCheckoutOrder>>;
    try {
      response = await processCheckoutOrder({
        couponCode: coupon?.code,
        customer: values,
        items: items.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
        })),
      });
    } catch (error) {
      console.error("[checkout] No se pudo confirmar el pedido:", error);
      setServerError(
        "No pudimos confirmar el pedido. Antes de volver a intentar, revisá si te llegó un correo de confirmación.",
      );
      return;
    }

    if (!response.success) {
      setServerError(response.error);
      return;
    }

    setIsRedirecting(true);
    clearCart();

    if (response.paymentMethod === "BANK_TRANSFER" || response.paymentMethod === "CASH") {
      router.push(response.redirectUrl);
      return;
    }

    // Redirección externa hacia Checkout Pro de Mercado Pago
    window.location.assign(response.redirectUrl);
  }

  if (!mounted) {
    return (
      <main className="w-full px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="h-96 animate-pulse bg-cream lg:col-span-7" />
          <div className="h-80 animate-pulse bg-cream lg:col-span-5" />
        </div>
      </main>
    );
  }

  if (items.length === 0 && !isRedirecting) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6 lg:px-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center border border-stone-200 bg-cream/50">
          <ShoppingBag className="h-6 w-6 text-stone-500" strokeWidth={1.3} />
        </div>
        <h1 className="display mt-6 text-[clamp(32px,4vw,60px)] text-ink">
          Tu carrito está vacío
        </h1>
        <p className="mt-2 font-sans text-xs font-normal text-stone-500">
          Seleccioná tus prendas en el catálogo antes de iniciar el proceso de
          compra.
        </p>
        <Link
          href="/productos"
          className="pressable mt-8 inline-flex h-14 items-center gap-2 rounded-full bg-ink px-8 text-[15px] font-semibold text-paper hover:bg-espresso"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Explorar Catálogo
        </Link>
      </main>
    );
  }

  const subtotal = getSubtotal();
  const subtotalForShipping = subtotal;
  // El monto del cupón sigue al carrito; la compra mínima se revalida al confirmar
  const appliedAmount = coupon ? couponAmount(coupon, subtotal) : 0;
  const isCash = selectedPaymentMethod === "CASH";
  const cashAvailable = selectedMethod?.type === "PICKUP";
  // Transferencia y efectivo comparten el descuento
  const isBankTransfer = selectedPaymentMethod === "BANK_TRANSFER" || (isCash && bankTransfer.enabled);
  const selectedQuote = selectedMethod ? quoteFor(selectedMethod, subtotal) : null;
  const shippingCost = selectedQuote?.available ? selectedQuote.cost : 0;
  // Precio de transferencia propio de cada variante (si lo tiene); el servidor recalcula igual al confirmar
  const transferSavings = transferSavingsFor(
    items.map((i) => ({ cardUnit: i.unitPrice, cashUnit: i.cashUnitPrice ?? null, quantity: i.quantity })),
    bankTransfer.discountPercentage
  );
  const totals = computeOrderTotals({
    subtotal,
    shippingCost,
    isBankTransfer,
    bankTransferDiscountPercentage: bankTransfer.discountPercentage,
    transferSavings,
    coupon: coupon ? { amount: appliedAmount } : null,
  });
  const transferDiscountAmount = totals.transferDiscount;
  const finalTotal = totals.totalAmount;

  const isSending = isSubmitting || isRedirecting;
  const shippingPending = !selectedQuote?.available || (isQuoting && selectedMethod !== null && needsQuote(selectedMethod));
  const payButton = (className: string) => (
    <button
      type="submit"
      disabled={isSending || isQuoting}
      className={`pressable h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-colors hover:bg-espresso disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {isSending ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>
            {selectedPaymentMethod === "MERCADOPAGO" ? "Conectando con Mercado Pago..." : "Confirmando Orden..."}
          </span>
        </>
      ) : selectedPaymentMethod === "MERCADOPAGO" ? (
        "Pagar con Mercado Pago"
      ) : selectedPaymentMethod === "CASH" ? (
        "Confirmar pedido en efectivo"
      ) : (
        "Confirmar Pedido por Transferencia"
      )}
    </button>
  );

  return (
    <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-16">
      {/* Encabezado Editorial del Checkout */}
      <div className="mb-6 border-b border-stone-200 pb-4 lg:mb-12 lg:pb-8">
        <h1 className="display text-[clamp(32px,4vw,60px)] text-ink">
          Finalizar compra
        </h1>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
        {/* Resumen plegable: solo en celular, para ver el pedido y el total sin bajar */}
        <details className="group -mb-6 border border-stone-200 bg-cream lg:hidden">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink">
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="size-4" strokeWidth={1.6} aria-hidden="true" />
              Ver resumen del pedido ({items.reduce((n, i) => n + i.quantity, 0)})
            </span>
            <span className="tabular">{arsFormatter.format(finalTotal)}</span>
          </summary>
          <div className="px-4 pb-2">
            <ul className="divide-y divide-stone-200/80">
              {items.map((item) => (
                <li key={item.variantId} className="flex gap-4 py-4">
                  <div className="relative aspect-[3/4] w-16 shrink-0 overflow-hidden bg-cream">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt={item.productName}
                        fill
                        sizes="64px"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {item.productName}
                      </p>
                      <p className="mt-1 font-sans text-xs font-normal text-stone-500">
                        {item.colorName} / Talle {item.sizeName}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between font-sans text-xs font-normal">
                      <span className="text-stone-500">
                        Cant. {item.quantity}
                      </span>
                      <span className="text-ink">
                        {arsFormatter.format(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </details>

        {/* COLUMNA IZQUIERDA: Flujo de Datos del Comprador (7 columnas) */}
        <div className="space-y-14 lg:col-span-7">
          {serverError && (
            <div
              ref={serverErrorRef}
              role="alert"
              tabIndex={-1}
              className="flex items-start gap-3 border border-red-300 bg-red-50/60 p-4 text-xs font-normal text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brick" />
              <p>{serverError}</p>
            </div>
          )}

          {/* PASO 1 / TUS DATOS (se compra como invitada: la cuenta es opcional) */}
          <section>
            <div className="border-b border-stone-200 pb-3">
              <h2 className="flex items-center gap-3 font-sans text-lg font-semibold text-ink">
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-paper">1</span>Tus datos
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-6">
              <div className="sm:col-span-6">
                <label htmlFor="email" className={labelMinimalClass}>
                  Correo Electrónico *
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="tu@correo.com"
                  {...register("email")}
                  {...errorProps("email")}
                  className={inputMinimalClass}
                />
                {errors.email && (
                  <p id="email-error" className="mt-1.5 text-xs font-normal text-brick">{errors.email.message}</p>
                )}
              </div>
              <p className="-mt-3 text-[13px] text-stone-600 sm:col-span-6">
                {sessionUser ? (
                  <>Comprás con tu cuenta. Podés cambiar estos datos solo para este pedido.</>
                ) : (
                  <>
                    Comprás sin crear cuenta, como invitada.{" "}
                    <Link
                      href="/login?callbackUrl=/checkout"
                      className="font-semibold text-chocolate underline underline-offset-2 hover:text-ink"
                    >
                      ¿Ya tenés cuenta? Iniciá sesión
                    </Link>
                  </>
                )}
              </p>
              <div className="sm:col-span-3">
                <label htmlFor="firstName" className={labelMinimalClass}>
                  Nombre *
                </label>
                <input
                  id="firstName"
                  type="text"
                  autoComplete="given-name"
                  placeholder="Nombre"
                  {...register("firstName")}
                  {...errorProps("firstName")}
                  className={inputMinimalClass}
                />
                {errors.firstName && (
                  <p id="firstName-error" className="mt-1.5 text-xs font-normal text-brick">{errors.firstName.message}</p>
                )}
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="lastName" className={labelMinimalClass}>
                  Apellido *
                </label>
                <input
                  id="lastName"
                  type="text"
                  autoComplete="family-name"
                  placeholder="Apellido"
                  {...register("lastName")}
                  {...errorProps("lastName")}
                  className={inputMinimalClass}
                />
                {errors.lastName && (
                  <p id="lastName-error" className="mt-1.5 text-xs font-normal text-brick">{errors.lastName.message}</p>
                )}
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="documentNumber" className={labelMinimalClass}>
                  DNI o CUIL/CUIT (Facturación ARCA) *
                </label>
                <input
                  id="documentNumber"
                  type="text"
                  inputMode="numeric"
                  placeholder="Sin puntos ni guiones"
                  {...register("documentNumber")}
                  {...errorProps("documentNumber")}
                  className={inputMinimalClass}
                />
                {errors.documentNumber && (
                  <p id="documentNumber-error" className="mt-1.5 text-xs font-normal text-brick">{errors.documentNumber.message}</p>
                )}
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="phone" className={labelMinimalClass}>
                  Teléfono / WhatsApp *
                </label>
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="11 2345 6789"
                  {...register("phone")}
                  {...errorProps("phone")}
                  className={inputMinimalClass}
                />
                {errors.phone && (
                  <p id="phone-error" className="mt-1.5 text-xs font-normal text-brick">{errors.phone.message}</p>
                )}
              </div>
            </div>
          </section>

          {/* PASO 2 / ENTREGA: método y, si es a domicilio, la dirección */}
          <section>
            <div className="border-b border-stone-200 pb-3">
              <h2 className="flex items-center gap-3 font-sans text-lg font-semibold text-ink">
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-paper">2</span>Entrega
              </h2>
            </div>

            {availableMethods.length === 0 ? (
              <p className="mt-6 border border-stone-200 bg-cream/50 p-4 text-xs font-normal text-stone-600">
                Todavía no tenemos envíos configurados para {selectedProvince}.
                Escribinos y lo coordinamos.
              </p>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {availableMethods.map((method) => {
                  const isSelected = selectedMethod?.id === method.id;
                  const quote = quoteFor(method, subtotalForShipping);
                  const cost = quote.available ? quote.cost : null;
                  const pending = isQuoting && needsQuote(method);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => selectShippingMethod(method)}
                      aria-pressed={isSelected}
                      aria-describedby={quote.available ? undefined : `quote-${method.id}`}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-[border-color,box-shadow] duration-150 ${
                        isSelected
                          ? "border-ink bg-white shadow-[0_0_0_1px_var(--color-ink)]"
                          : "border-stone-200 bg-white hover:border-stone-400"
                      }`}
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <div>
                          <span className="block text-[15px] font-semibold text-ink">
                            {method.name}
                          </span>
                          {(method.description || method.estimatedDelivery) && (
                            <span className="mt-1 block text-xs font-normal text-stone-500">
                              {[method.description, method.estimatedDelivery]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                          {method.type === "PICKUP" && showroomAddress && (
                            <span className="mt-1 block text-xs font-normal text-stone-500">
                              {showroomAddress}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="tabular text-sm font-semibold whitespace-nowrap text-ink">
                            {shippingPriceLabel({ quote, needsQuote: needsQuote(method), isQuoting }) ?? "—"}
                          </span>
                          {isSelected && (
                            <Check className="h-4 w-4 text-ink" strokeWidth={1.6} />
                          )}
                        </div>
                      </div>
                      {!quote.available && !pending && (
                        <span id={`quote-${method.id}`} className="mt-3 block text-xs text-stone-600">
                          {quoteFailed
                            ? "No pudimos cotizar este envío."
                            : QUOTE_UNAVAILABLE_MESSAGES[quote.reason]}
                        </span>
                      )}
                      {!pending && quote.available && quote.zoneName && (
                        <span className="mt-2 block text-xs text-stone-600">Zona {quote.zoneName}</span>
                      )}
                      {!pending && method.freeShippingThreshold !== null && cost !== null && cost > 0 && (
                        <span className="mt-3 block text-[13px] text-chocolate">
                          Gratis desde {arsFormatter.format(method.freeShippingThreshold)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {quoteFailed && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-brick">
                <span>Esperá un momento y probá de nuevo.</span>
                <button
                  type="button"
                  onClick={() => setQuoteAttempt((n) => n + 1)}
                  className="pressable inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
                >
                  Reintentar cotización
                </button>
              </div>
            )}
            {errors.shippingMethodId && (
              <p className="mt-2 text-xs font-normal text-brick">
                {errors.shippingMethodId.message}
              </p>
            )}

            {needsAddress && (
              <div className="mt-7 grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <label htmlFor="postalCode" className={labelMinimalClass}>
                  Código Postal *
                </label>
                <input
                  id="postalCode"
                  type="text"
                  autoComplete="postal-code"
                  placeholder="1425"
                  {...register("postalCode", {
                    onChange: () => {
                      setQuoted((previous) => (previous?.quotes ? previous : null));
                      // La sucursal elegida es del CP anterior
                      if (getValues("branchCode")) setValue("branchCode", "");
                    },
                  })}
                  {...errorProps("postalCode")}
                  className={inputMinimalClass}
                />
                {errors.postalCode && (
                  <p id="postalCode-error" className="mt-1.5 text-xs font-normal text-brick">{errors.postalCode.message}</p>
                )}
              </div>
              {!isBranchDelivery && (
              <div className="sm:col-span-4">
                <label htmlFor="city" className={labelMinimalClass}>
                  Localidad / Ciudad *
                </label>
                <input
                  id="city"
                  type="text"
                  autoComplete="address-level2"
                  placeholder="Palermo"
                  {...register("city")}
                  {...errorProps("city")}
                  className={inputMinimalClass}
                />
                {errors.city && (
                  <p id="city-error" className="mt-1.5 text-xs font-normal text-brick">{errors.city.message}</p>
                )}
              </div>
              )}
              <div className="sm:col-span-6">
                <label htmlFor="state" className={labelMinimalClass}>
                  Provincia *
                </label>
                <select
                  id="state"
                  autoComplete="address-level1"
                  {...register("state", {
                    onChange: (e) => handleProvinceChange(e.target.value),
                  })}
                  {...errorProps("state")}
                  className={inputMinimalClass}
                >
                  {ARGENTINA_PROVINCES.map((province) => (
                    <option key={province} value={province}>
                      {province}
                    </option>
                  ))}
                </select>
                {errors.state && (
                  <p id="state-error" className="mt-1.5 text-xs font-normal text-brick">{errors.state.message}</p>
                )}
              </div>
              {isBranchDelivery ? (
                <div className="sm:col-span-6">
                  <BranchPicker
                    postalCode={postalCode}
                    value={branchCode}
                    onChange={(code) => setValue("branchCode", code, { shouldValidate: true })}
                    error={errors.branchCode?.message}
                  />
                </div>
              ) : (
              <>
              <div className="sm:col-span-4">
                <label htmlFor="street" className={labelMinimalClass}>
                  Calle *
                </label>
                <input
                  id="street"
                  type="text"
                  autoComplete="address-line1"
                  placeholder="Ej. Av. Alvear"
                  {...register("street")}
                  {...errorProps("street")}
                  className={inputMinimalClass}
                />
                {errors.street && (
                  <p id="street-error" className="mt-1.5 text-xs font-normal text-brick">{errors.street.message}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="number" className={labelMinimalClass}>
                  Altura *
                </label>
                <input
                  id="number"
                  type="text"
                  inputMode="numeric"
                  placeholder="1850"
                  {...register("number")}
                  {...errorProps("number")}
                  className={inputMinimalClass}
                />
                {errors.number && (
                  <p id="number-error" className="mt-1.5 text-xs font-normal text-brick">{errors.number.message}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="apartment" className={labelMinimalClass}>
                  Piso / Depto <span className="font-normal text-stone-600">(opcional)</span>
                </label>
                <input
                  id="apartment"
                  type="text"
                  autoComplete="address-line2"
                  placeholder="3 A"
                  {...register("apartment")}
                  className={inputMinimalClass}
                />

              </div>
              <div className="sm:col-span-4">
                {showNotes ? (
                  <>
                    <label htmlFor="notes" className={labelMinimalClass}>
                      Indicaciones para la entrega <span className="font-normal text-stone-600">(opcional)</span>
                    </label>
                    <input
                      id="notes"
                      type="text"
                      placeholder="Portería, franja horaria, referencias…"
                      {...register("notes")}
                      className={inputMinimalClass}
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNotes(true)}
                    className="-my-1 inline-flex min-h-11 items-center text-sm font-semibold text-chocolate underline underline-offset-2 hover:text-ink sm:mt-7"
                  >
                    + Agregar indicaciones para la entrega
                  </button>
                )}
              </div>
              </>
              )}
              </div>
            )}
          </section>

          {/* PASO 03 / FORMA DE PAGO */}
          <section>
            <div className="border-b border-stone-200 pb-3">
              <h2 className="flex items-center gap-3 font-sans text-lg font-semibold text-ink">
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-paper">3</span>Pago
              </h2>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Mercado Pago: opción por defecto */}
              <button
                type="button"
                onClick={() =>
                  setValue("paymentMethod", "MERCADOPAGO", {
                    shouldValidate: true,
                  })
                }
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-[border-color,box-shadow] duration-150 ${
                  selectedPaymentMethod === "MERCADOPAGO"
                    ? "border-ink bg-white shadow-[0_0_0_1px_var(--color-ink)]"
                    : "border-stone-200 bg-white hover:border-stone-400"
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <span className="block text-[15px] font-semibold text-ink">
                      Mercado Pago
                    </span>
                    <span className="mt-1.5 inline-block rounded-full bg-cream px-2.5 py-0.5 text-xs font-bold text-chocolate">
                      Tarjetas &amp; Dinero en Cuenta
                    </span>
                  </div>
                  {selectedPaymentMethod === "MERCADOPAGO" && (
                    <Check className="h-4 w-4 shrink-0 text-ink" strokeWidth={1.6} />
                  )}
                </div>

                <p className="mt-4 font-sans text-xs font-normal leading-relaxed text-stone-500">
                  Tarjetas de crédito (hasta {INTEREST_FREE_INSTALLMENTS} cuotas sin interés),
                  débito o saldo de Mercado Pago, con acreditación instantánea.
                </p>
              </button>

              {/* Transferencia Bancaria (descuento configurable) */}
              {bankTransfer.enabled && (
              <button
                type="button"
                onClick={() =>
                  setValue("paymentMethod", "BANK_TRANSFER", {
                    shouldValidate: true,
                  })
                }
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-[border-color,box-shadow] duration-150 ${
                  selectedPaymentMethod === "BANK_TRANSFER"
                    ? "border-ink bg-white shadow-[0_0_0_1px_var(--color-ink)]"
                    : "border-stone-200 bg-white hover:border-stone-400"
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <span className="block text-[15px] font-semibold text-ink">
                      Transferencia Bancaria
                    </span>
                    <span className="mt-1.5 inline-block rounded-full bg-cream px-2.5 py-0.5 text-xs font-bold text-chocolate">
                      {bankTransfer.discountPercentage}% OFF Adicional
                    </span>
                  </div>
                  {selectedPaymentMethod === "BANK_TRANSFER" && (
                    <Check className="h-4 w-4 shrink-0 text-ink" strokeWidth={1.6} />
                  )}
                </div>

                <p className="mt-4 font-sans text-xs font-normal leading-relaxed text-stone-500">
                  Transferí desde cualquier banco o billetera virtual a nuestro
                  CBU / Alias con descuento directo sobre el total.
                </p>
              </button>
              )}

              {/* Efectivo: solo retirando en el local */}
              <button
                type="button"
                disabled={!cashAvailable}
                aria-pressed={isCash}
                onClick={() => setValue("paymentMethod", "CASH", { shouldValidate: true })}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-[border-color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                  isCash
                    ? "border-ink bg-white shadow-[0_0_0_1px_var(--color-ink)]"
                    : "border-stone-200 bg-white enabled:hover:border-stone-400"
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <span className="block text-[15px] font-semibold text-ink">Efectivo en el local</span>
                    {bankTransfer.enabled && bankTransfer.discountPercentage > 0 && (
                      <span className="mt-1.5 inline-block rounded-full bg-cream px-2.5 py-0.5 text-xs font-bold text-chocolate">
                        {bankTransfer.discountPercentage}% OFF Adicional
                      </span>
                    )}
                  </div>
                  {isCash && <Check className="h-4 w-4 shrink-0 text-ink" strokeWidth={1.6} />}
                </div>
                <p className="mt-4 font-sans text-xs font-normal leading-relaxed text-stone-500">
                  {cashAvailable
                    ? "Pagás al retirar. Reservamos tus prendas por 24 hs hábiles."
                    : "Disponible eligiendo retiro en el local como método de entrega."}
                </p>
              </button>
            </div>
          </section>
        </div>

        {/* COLUMNA DERECHA: Resumen del Pedido (5 columnas, sticky top-28) */}
        <div className="h-fit lg:sticky lg:top-28 lg:col-span-5">
          <div className="bg-cream p-6 sm:p-8">
            <h2 className="border-b border-chocolate/15 pb-4 font-sans text-lg font-semibold text-ink">
              Resumen
            </h2>

            {/* Lista de prendas compradas (en celular va en el resumen plegable de arriba) */}
            <div className="hidden lg:block">
            <ul className="divide-y divide-stone-200/80">
              {items.map((item) => (
                <li key={item.variantId} className="flex gap-4 py-4">
                  <div className="relative aspect-[3/4] w-16 shrink-0 overflow-hidden bg-cream">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt={item.productName}
                        fill
                        sizes="64px"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {item.productName}
                      </p>
                      <p className="mt-1 font-sans text-xs font-normal text-stone-500">
                        {item.colorName} / Talle {item.sizeName}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between font-sans text-xs font-normal">
                      <span className="text-stone-500">
                        Cant. {item.quantity}
                      </span>
                      <span className="text-ink">
                        {arsFormatter.format(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            </div>

            {/* Desglose tipográfico fino */}
            <div className="mt-4 space-y-3 border-t border-stone-200 pt-5 font-sans text-xs font-normal">
              <div className="flex justify-between text-stone-600">
                <span className="">Subtotal</span>
                <span className="text-sm text-ink">
                  {arsFormatter.format(subtotal)}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {coupon ? (
                  <div className="flex items-center justify-between gap-3 text-chocolate">
                    <span>
                      Cupón <strong>{coupon.code}</strong>{" "}
                      <button type="button" onClick={removeCoupon} className="ml-1 text-stone-600 underline underline-offset-2">
                        Quitar
                      </button>
                    </span>
                    <span className="text-sm">-{arsFormatter.format(totals.couponDiscount)}</span>
                  </div>
                ) : !showCoupon && !couponError ? (
                  <button
                    type="button"
                    onClick={() => setShowCoupon(true)}
                    className="-my-2 inline-flex min-h-11 items-center self-start text-sm font-semibold text-chocolate underline underline-offset-2 hover:text-ink"
                  >
                    ¿Tenés un cupón de descuento?
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <label htmlFor="coupon-code" className="sr-only">
                      Código de cupón
                    </label>
                    <input
                      id="coupon-code"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      onKeyDown={(e) => {
                        // Enter aplica el cupón en vez de confirmar la compra
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void applyCoupon();
                        }
                      }}
                      placeholder="Código de cupón"
                      maxLength={40}
                      className="h-11 min-w-0 flex-1 rounded-full border border-stone-300 bg-white px-4 text-base text-ink uppercase placeholder:normal-case focus:border-ink focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void applyCoupon()}
                      disabled={checkingCoupon || !couponInput.trim()}
                      className="pressable inline-flex h-11 items-center rounded-full border border-ink px-5 text-sm font-semibold text-ink disabled:opacity-40"
                    >
                      {checkingCoupon ? "Aplicando…" : "Aplicar"}
                    </button>
                  </div>
                )}
                {couponError && (
                  <p role="alert" className="text-brick">
                    {couponError}
                  </p>
                )}
              </div>

              {isBankTransfer && transferDiscountAmount > 0 && (
                <div className="flex justify-between text-chocolate">
                  <span className="">
                    Ahorro {isCash ? "Efectivo" : "Transferencia"} ({Math.round((transferDiscountAmount / Math.max(1, subtotal - appliedAmount)) * 100)}%
                    OFF)
                  </span>
                  <span className="text-sm font-normal">
                    -{arsFormatter.format(transferDiscountAmount)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-stone-600">
                <span className="">Envío</span>
                <span className="tabular text-sm font-semibold text-ink">
                  {!selectedMethod || !selectedQuote
                    ? "Elegí una entrega"
                    : (shippingPriceLabel({ quote: selectedQuote, needsQuote: needsQuote(selectedMethod), isQuoting }) ??
                      "A cotizar")}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-t border-stone-200 pt-4">
                <span className="text-base font-semibold text-ink">
                  Total
                </span>
                <span className="tabular text-[28px] font-semibold text-ink">
                  {arsFormatter.format(finalTotal)}
                </span>
              </div>
            </div>

            {payButton("mt-7 hidden lg:flex")}

            <p className="mt-4 text-center font-sans text-xs font-normal leading-relaxed text-stone-500">
              Al confirmar tu pedido, reservamos el stock de tus prendas de
              forma inmediata y te enviamos el resumen por correo electrónico.
            </p>
          </div>
        </div>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-stone-200 bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-sm font-semibold text-ink">Total</span>
            <span className="tabular text-xl font-semibold text-ink">
              {arsFormatter.format(finalTotal)}
              {shippingPending && <span className="ml-1 text-[13px] font-normal text-stone-600">+ envío</span>}
            </span>
          </div>
          {payButton("flex")}
        </div>
      </form>
    </main>
  );
}
