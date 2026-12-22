"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Shirt,
  PlusCircle,
  Tags,
  ExternalLink,
  ShieldCheck,
  Truck,
  Undo2,
  Settings,
  Megaphone,
  Mail,
  Layers,
  Boxes,
  Type,
  Ticket,
  Calculator,
  ArrowUpRight,
} from "lucide-react";

const ADMIN_NAV_ITEMS = [
  {
    label: "Resumen General",
    href: "/admin",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    label: "Órdenes de Compra",
    href: "/admin/ordenes",
    icon: ShoppingBag,
    exact: false,
  },
  {
    label: "Catálogo de Productos",
    href: "/admin/productos",
    icon: Shirt,
    exact: true,
  },
  {
    label: "Categorías",
    href: "/admin/categorias",
    icon: Tags,
    exact: false,
  },
  {
    label: "Nuevo Producto",
    href: "/admin/productos/nuevo",
    icon: PlusCircle,
    exact: true,
  },
  {
    label: "Contenido",
    href: "/admin/contenido",
    icon: Megaphone,
    exact: false,
  },
  {
    label: "Textos",
    href: "/admin/textos",
    icon: Type,
    exact: false,
  },
  {
    label: "Colecciones",
    href: "/admin/colecciones",
    icon: Boxes,
    exact: false,
  },
  {
    label: "Outfits",
    href: "/admin/outfits",
    icon: Layers,
    exact: false,
  },
  {
    label: "Cupones y pop-up",
    href: "/admin/cupones",
    icon: Ticket,
    exact: false,
  },
  {
    label: "Newsletter",
    href: "/admin/newsletter",
    icon: Mail,
    exact: false,
  },
  {
    label: "Envíos",
    href: "/admin/envios",
    icon: Truck,
    exact: false,
  },
  {
    label: "Arrepentimientos",
    href: "/admin/arrepentimientos",
    icon: Undo2,
    exact: false,
  },
  {
    label: "Configuración",
    href: "/admin/configuracion",
    icon: Settings,
    exact: false,
  },
];

export function AdminSidebar({ systemUrl }: { systemUrl?: string | null }) {
  const pathname = usePathname();

  return (
    <aside className="flex w-full flex-col border-b border-stone-200 bg-espresso text-stone-200 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
      {/* Identidad del Backoffice */}
      <div className="flex h-16 items-center justify-between border-b border-cream/15 px-6">
        <Link href="/admin" className="flex items-center gap-2.5">
          <Image src="/logo-light.png" alt="OL." width={688} height={354} className="h-9 w-auto" />
          <span className="rounded bg-cream/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-stone-300 uppercase">
            Admin
          </span>
        </Link>

        <ShieldCheck className="h-4 w-4 text-emerald-400" />
      </div>

      {/* Navegación Principal */}
      <nav className="flex-1 space-y-1 px-3 py-5">
        <p className="px-3 pb-2 text-[10px] font-semibold tracking-widest text-stone-500 uppercase">
          Gestión Operativa
        </p>

        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition-colors ${
                isActive
                  ? "bg-white text-ink shadow-xs"
                  : "text-cream/80 hover:bg-cream/10 hover:text-paper"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Pie del Sidebar: accesos al sistema de gestión y a la tienda pública */}
      <div className="space-y-2 border-t border-cream/15 p-4">
        {systemUrl && (
          <a
            href={systemUrl}
            className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-cream px-3.5 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-paper"
          >
            <span className="flex items-center gap-2.5">
              <Calculator className="h-4 w-4 shrink-0 text-chocolate" aria-hidden="true" />
              <span>
                Sistema de gestión
                <span className="block text-[11px] font-medium text-stone-500">
                  Stock, ventas y costos
                </span>
              </span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-chocolate" aria-hidden="true" />
          </a>
        )}
        <Link
          href="/"
          target="_blank"
          className="flex items-center justify-between rounded-lg border border-cream/15 bg-cream/5 px-3.5 py-2.5 text-xs font-medium text-stone-300 transition-colors hover:border-cream/30 hover:text-paper"
        >
          <span>Ver Tienda Pública</span>
          <ExternalLink className="h-3.5 w-3.5 text-stone-400" />
        </Link>
      </div>
    </aside>
  );
}
