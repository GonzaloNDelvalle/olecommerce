"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface MenuLink {
  href: string;
  label: string;
  /** Subcategorías. */
  children?: MenuLink[];
}

export interface MenuGroup {
  title: string;
  items: MenuLink[];
}

const desktopLink =
  "block rounded-xl py-2 pr-3 text-sm font-medium transition-colors duration-150 hover:bg-cream hover:text-chocolate";
const mobileLink = "flex min-h-11 items-center rounded-lg pr-2 font-medium hover:text-chocolate";

/** Panel en columnas. Lo muestra el `group` que lo envuelve (hover o foco). */
export function DesktopProductsMenu({ href, groups }: { href: string; groups: MenuGroup[] }) {
  return (
    <div className="invisible absolute top-full -left-6 z-10 origin-[40px_top] scale-[0.97] pt-3 opacity-0 transition-[opacity,visibility,scale] duration-150 ease-out group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:visible group-hover:scale-100 group-hover:opacity-100 motion-reduce:scale-100">
      <div
        data-lenis-prevent
        className="max-h-[calc(100dvh-10rem)] w-max max-w-[calc(100vw-18rem)] overflow-y-auto overscroll-contain rounded-3xl border border-stone-200 bg-paper px-4 pt-5 pb-3 shadow-[0_24px_60px_rgba(44,33,25,0.16)]"
      >
        <div className="flex flex-wrap gap-x-2 gap-y-5">
          {groups.map((group) => (
            <div key={group.title} className="w-[164px]">
              <p className="px-3 pb-2 text-[11px] font-bold tracking-[0.14em] text-stone-500 uppercase">{group.title}</p>
              <ul>
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={cn(desktopLink, "pl-3 text-ink")}>
                      {item.label}
                    </Link>
                    {item.children?.map((sub) => (
                      <Link key={sub.href} href={sub.href} className={cn(desktopLink, "pl-6 text-[13px] text-stone-600")}>
                        {sub.label}
                      </Link>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <Link
          href={href}
          className="mx-3 mt-3 block border-t border-stone-200 pt-3.5 pb-1.5 text-sm font-bold text-ink hover:text-chocolate"
        >
          Ver todo →
        </Link>
      </div>
    </div>
  );
}

/** Acordeón por grupo: uno solo abierto a la vez. */
export function MobileProductsMenu({ groups }: { groups: MenuGroup[] }) {
  const [openTitle, setOpenTitle] = useState<string | null>(null);

  return (
    <div className="pb-1">
      {groups.map((group) => {
        const open = openTitle === group.title;
        return (
          <div key={group.title} className="border-t border-stone-200 first:border-t-0">
            <button
              type="button"
              onClick={() => setOpenTitle(open ? null : group.title)}
              aria-expanded={open}
              className="flex min-h-12 w-full items-center justify-between px-2 text-left text-[15px] font-semibold text-ink"
            >
              {group.title}
              <ChevronDown
                className={cn("size-[18px] transition-transform duration-200", open && "rotate-180")}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
            {open && (
              <ul className="grid grid-cols-2 items-start gap-x-2 pb-2.5 pl-4 transition-opacity duration-150 ease-out starting:opacity-0">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={cn(mobileLink, "text-[15px] text-ink")}>
                      {item.label}
                    </Link>
                    {item.children?.map((sub) => (
                      <Link key={sub.href} href={sub.href} className={cn(mobileLink, "pl-3.5 text-sm text-stone-600")}>
                        {sub.label}
                      </Link>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
