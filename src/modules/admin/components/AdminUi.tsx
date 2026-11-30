import type { ReactNode } from "react";

/** Piezas visuales compartidas por las pantallas nuevas del backoffice. */

export const adminInputClass =
  "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-stone-400 focus:border-chocolate focus:outline-none";
export const adminLabelClass =
  "block text-[13px] font-semibold text-ink";
export const adminPrimaryButtonClass =
  "pressable inline-flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-espresso disabled:cursor-not-allowed disabled:opacity-60";
export const adminSecondaryButtonClass =
  "pressable inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-4 py-2 text-[13px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60";

export function AdminPageHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <header className="mb-8">
      <h1 className="display text-[clamp(28px,3vw,44px)] text-ink">
        {title}
      </h1>
      {description && (
        <p className="mt-1 max-w-2xl text-sm text-stone-500">{description}</p>
      )}
    </header>
  );
}

export function AdminCard({
  title,
  description,
  children,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-2xs">
      {title && (
        <div className="mb-5">
          <h2 className="eyebrow text-chocolate">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-xs text-stone-500">{description}</p>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

export function AdminNotice({
  tone,
  children,
}: {
  tone: "error" | "success" | "warning";
  children: ReactNode;
}) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${styles}`}
    >
      {children}
    </div>
  );
}

export function AdminSkeleton() {
  return <div className="h-64 animate-pulse rounded-xl bg-stone-200/60" />;
}
