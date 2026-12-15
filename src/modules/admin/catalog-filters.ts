import { ProductStatus } from "@prisma/client";

/**
 * Filtros del catálogo del admin, leídos de la URL:
 * `/admin/productos?estado=borradores&q=blazer&pagina=2`.
 *
 * Vive aparte de las server actions (un archivo "use server" solo puede
 * exportar funciones async) y es puro para poder testearlo sin base.
 */

export const ADMIN_CATALOG_PAGE_SIZE = 25;

/** Largo máximo de la búsqueda: el nombre del producto admite 200. */
const MAX_QUERY_LENGTH = 100;

/** Pestañas en el orden en que se muestran. La primera es la de por defecto. */
export const ADMIN_CATALOG_TABS = [
  { slug: "activos", label: "Activos", status: ProductStatus.ACTIVE },
  { slug: "borradores", label: "Borradores", status: ProductStatus.DRAFT },
  { slug: "archivados", label: "Archivados", status: ProductStatus.ARCHIVED },
] as const;

export type AdminCatalogTabSlug = (typeof ADMIN_CATALOG_TABS)[number]["slug"];

export interface AdminCatalogSearchParams {
  estado?: string | string[];
  q?: string | string[];
  pagina?: string | string[];
}

export interface AdminCatalogFilters {
  tab: AdminCatalogTabSlug;
  status: ProductStatus;
  query: string;
  page: number;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseAdminCatalogFilters(
  params: AdminCatalogSearchParams
): AdminCatalogFilters {
  const rawTab = first(params.estado)?.toLowerCase();
  const tab =
    ADMIN_CATALOG_TABS.find((t) => t.slug === rawTab) ?? ADMIN_CATALOG_TABS[0];

  const query = (first(params.q) ?? "").trim().slice(0, MAX_QUERY_LENGTH);

  const rawPage = Number.parseInt(first(params.pagina) ?? "", 10);
  const page = Number.isFinite(rawPage) && rawPage > 1 ? rawPage : 1;

  return { tab: tab.slug, status: tab.status, query, page };
}

/**
 * Arma el link del catálogo conservando los filtros. Omite los valores por
 * defecto para que la URL quede corta (`/admin/productos` = activos, pág. 1).
 */
export function adminCatalogHref(filters: {
  tab: AdminCatalogTabSlug;
  query?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (filters.tab !== ADMIN_CATALOG_TABS[0].slug) params.set("estado", filters.tab);
  if (filters.query) params.set("q", filters.query);
  if (filters.page && filters.page > 1) params.set("pagina", String(filters.page));
  const qs = params.toString();
  return qs ? `/admin/productos?${qs}` : "/admin/productos";
}
