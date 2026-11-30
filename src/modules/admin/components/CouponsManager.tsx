"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import {
  deleteAdminCoupon,
  saveAdminCoupon,
  sendAdminCoupon,
  type AdminCouponDTO,
} from "@/modules/admin/actions/admin-coupons.actions";
import {
  COUPON_KINDS,
  COUPON_STATUS_LABELS,
  couponLabel,
  type CouponKindId,
  type CouponTypeId,
} from "@/modules/coupons/coupon-rules";
import {
  AdminCard,
  AdminNotice,
  adminInputClass,
  adminLabelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
} from "@/modules/admin/components/AdminUi";
import { cn } from "@/lib/cn";

type Draft = {
  id?: string;
  code: string;
  description: string;
  kind: CouponKindId;
  type: CouponTypeId;
  value: string;
  minSubtotal: string;
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
  combinable: boolean;
  assignedEmail: string;
};

const EMPTY: Draft = {
  code: "",
  description: "",
  kind: "GENERAL",
  type: "PERCENT",
  value: "10",
  minSubtotal: "",
  startsAt: "",
  expiresAt: "",
  isActive: true,
  combinable: false,
  assignedEmail: "",
};

/** ISO → "YYYY-MM-DDTHH:mm" en la hora local del navegador. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

const dateFormatter = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" });

const STATUS_STYLES = {
  ACTIVE: "bg-emerald-50 text-emerald-800",
  SCHEDULED: "bg-amber-50 text-amber-800",
  EXPIRED: "bg-stone-100 text-stone-500",
  INACTIVE: "bg-stone-100 text-stone-500",
} as const;

export function CouponsManager({ coupons }: { coupons: AdminCouponDTO[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(
    action: () => Promise<{ success: boolean; message?: string; error?: string }>,
    onOk?: () => void
  ) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      setMessage(
        result.success
          ? { tone: "success", text: result.message ?? "Listo." }
          : { tone: "error", text: result.error ?? "No se pudo guardar." }
      );
      if (result.success) {
        onOk?.();
        router.refresh();
      }
    });
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  }

  function save() {
    if (!draft) return;
    run(
      () =>
        saveAdminCoupon({
          id: draft.id,
          code: draft.code,
          description: draft.description,
          kind: draft.kind,
          type: draft.type,
          value: Number(draft.value),
          minSubtotal: draft.minSubtotal ? Number(draft.minSubtotal) : null,
          startsAt: toIso(draft.startsAt),
          expiresAt: toIso(draft.expiresAt),
          isActive: draft.isActive,
          combinable: draft.combinable,
          assignedEmail: draft.assignedEmail.trim() || null,
        }),
      () => setDraft(null)
    );
  }

  const field = (key: "code" | "description" | "value" | "minSubtotal" | "startsAt" | "expiresAt" | "assignedEmail", label: string, type = "text", hint?: string) => (
    <div>
      <label htmlFor={`coupon-${key}`} className={adminLabelClass}>
        {label}
      </label>
      <input
        id={`coupon-${key}`}
        type={type}
        value={draft?.[key] ?? ""}
        onChange={(e) => set(key, e.target.value)}
        className={cn("mt-1.5", adminInputClass, key === "code" && "uppercase")}
      />
      {hint && <p className="mt-1 text-[11px] text-stone-400">{hint}</p>}
    </div>
  );

  return (
    <div className="space-y-6">
      {message && <AdminNotice tone={message.tone}>{message.text}</AdminNotice>}

      <AdminCard
        title="Cupones"
        description="Cada cuenta puede usar un cupón una sola vez. El de bienvenida se envía por email al confirmar la suscripción al newsletter."
      >
        {coupons.length === 0 && !draft && <p className="mb-4 text-sm text-stone-500">Todavía no creaste cupones.</p>}
        <ul className="divide-y divide-stone-200">
          {coupons.map((coupon) => (
            <li key={coupon.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900">
                  <span className="font-mono">{coupon.code}</span>
                  <span>{couponLabel(coupon)}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_STYLES[coupon.status])}>
                    {COUPON_STATUS_LABELS[coupon.status]}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-stone-500">
                  {COUPON_KINDS.find((kind) => kind.id === coupon.kind)?.label} · {coupon.uses}{" "}
                  {coupon.uses === 1 ? "uso" : "usos"} ·{" "}
                  {coupon.expiresAt ? `vence ${dateFormatter.format(new Date(coupon.expiresAt))}` : "sin vencimiento"}
                  {coupon.assignedEmail ? ` · solo ${coupon.assignedEmail}` : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={isPending || coupon.status !== "ACTIVE"}
                onClick={() => {
                  const email = window.prompt(`Enviar ${coupon.code} a este email:`, coupon.assignedEmail ?? "");
                  if (email) run(() => sendAdminCoupon(coupon.id, email));
                }}
                className={adminSecondaryButtonClass}
              >
                <Send className="h-3.5 w-3.5" /> Enviar
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    id: coupon.id,
                    code: coupon.code,
                    description: coupon.description ?? "",
                    kind: coupon.kind,
                    type: coupon.type,
                    value: String(coupon.value),
                    minSubtotal: coupon.minSubtotal ? String(coupon.minSubtotal) : "",
                    startsAt: toLocalInput(coupon.startsAt),
                    expiresAt: toLocalInput(coupon.expiresAt),
                    isActive: coupon.isActive,
                    combinable: coupon.combinable,
                    assignedEmail: coupon.assignedEmail ?? "",
                  })
                }
                aria-label={`Editar ${coupon.code}`}
                className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (window.confirm(`¿Eliminar el cupón ${coupon.code}?`)) run(() => deleteAdminCoupon(coupon.id));
                }}
                aria-label={`Eliminar ${coupon.code}`}
                className="rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        {!draft && (
          <button type="button" onClick={() => setDraft({ ...EMPTY })} className={cn(adminSecondaryButtonClass, "mt-4")}>
            <Plus className="h-4 w-4" /> Nuevo cupón
          </button>
        )}
      </AdminCard>

      {draft && (
        <AdminCard title={draft.id ? "Editar cupón" : "Nuevo cupón"}>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("code", "Código", "text", "Ej: BIENVENIDA10")}
            <div>
              <label htmlFor="coupon-kind" className={adminLabelClass}>
                Motivo
              </label>
              <select
                id="coupon-kind"
                value={draft.kind}
                onChange={(e) => set("kind", e.target.value as CouponKindId)}
                className={cn("mt-1.5", adminInputClass)}
              >
                {COUPON_KINDS.map((kind) => (
                  <option key={kind.id} value={kind.id}>
                    {kind.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="coupon-type" className={adminLabelClass}>
                Tipo de descuento
              </label>
              <select
                id="coupon-type"
                value={draft.type}
                onChange={(e) => set("type", e.target.value as CouponTypeId)}
                className={cn("mt-1.5", adminInputClass)}
              >
                <option value="PERCENT">Porcentaje (%)</option>
                <option value="FIXED">Monto fijo ($)</option>
              </select>
            </div>
            {field("value", draft.type === "PERCENT" ? "Porcentaje" : "Monto en pesos", "number")}
            {field("minSubtotal", "Compra mínima (opcional)", "number")}
            {field("assignedEmail", "Solo para este email (opcional)", "email", "Para un regalo personal, ej: cumpleaños")}
            {field("startsAt", "Empieza (opcional)", "datetime-local")}
            {field("expiresAt", "Vence (opcional)", "datetime-local")}
            <div className="sm:col-span-2">{field("description", "Nota interna (opcional)")}</div>
            <label className="inline-flex items-center gap-2 text-sm text-stone-700">
              <input type="checkbox" checked={draft.isActive} onChange={(e) => set("isActive", e.target.checked)} className="h-4 w-4 rounded border-stone-300" />
              Activo
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-stone-700">
              <input type="checkbox" checked={draft.combinable} onChange={(e) => set("combinable", e.target.checked)} className="h-4 w-4 rounded border-stone-300" />
              Se suma al descuento por efectivo / transferencia
            </label>
          </div>
          <div className="mt-6 flex items-center gap-3">
            <button type="button" onClick={save} disabled={isPending} className={adminPrimaryButtonClass}>
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar cupón
            </button>
            <button type="button" onClick={() => setDraft(null)} className={adminSecondaryButtonClass}>
              Cancelar
            </button>
          </div>
        </AdminCard>
      )}
    </div>
  );
}
