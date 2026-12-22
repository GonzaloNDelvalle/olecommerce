import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Plus,
  ExternalLink,
  Shirt,
  Layers,
  Search,
  X,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { getAdminCatalogProducts } from "@/modules/admin/actions/admin-products.actions";
import { ProductRowActions } from "@/modules/admin/components/ProductRowActions";
import {
  ADMIN_CATALOG_TABS,
  adminCatalogHref,
  parseAdminCatalogFilters,
  type AdminCatalogFilters,
  type AdminCatalogSearchParams,
} from "@/modules/admin/catalog-filters";

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

interface AdminProductsPageProps {
  searchParams: Promise<AdminCatalogSearchParams>;
}

/** Pestañas Activos / Borradores / Archivados con su cantidad. */
function StatusTabs({
  filters,
  counts,
}: {
  filters: AdminCatalogFilters;
  counts: Record<(typeof ADMIN_CATALOG_TABS)[number]["status"], number>;
}) {
  return (
    <nav
      aria-label="Filtrar por estado"
      className="flex flex-wrap items-center gap-2"
    >
      {ADMIN_CATALOG_TABS.map((tab) => {
        const isSelected = filters.tab === tab.slug;
        return (
          <Link
            key={tab.slug}
            // Al cambiar de pestaña se conserva la búsqueda y se vuelve a la página 1
            href={adminCatalogHref({ tab: tab.slug, query: filters.query })}
            aria-current={isSelected ? "page" : undefined}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
              isSelected
                ? "bg-ink text-paper"
                : "border border-stone-200 bg-white text-stone-600 hover:border-stone-400 hover:text-ink"
            }`}
          >
            {tab.label}
            <span
              className={`tabular rounded-full px-1.5 py-0.5 text-[11px] ${
                isSelected ? "bg-paper/15 text-paper" : "bg-stone-100 text-stone-500"
              }`}
            >
              {counts[tab.status]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Búsqueda por nombre, slug o SKU. Es un formulario GET común: la búsqueda
 * queda en la URL y funciona sin JavaScript.
 */
function CatalogSearch({ filters }: { filters: AdminCatalogFilters }) {
  return (
    <form
      action="/admin/productos"
      method="get"
      role="search"
      className="flex w-full max-w-sm items-center gap-2"
    >
      {filters.tab !== ADMIN_CATALOG_TABS[0].slug && (
        <input type="hidden" name="estado" value={filters.tab} />
      )}
      <label className="relative flex-1">
        <span className="sr-only">Buscar productos</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input
          type="search"
          name="q"
          defaultValue={filters.query}
          placeholder="Buscar por nombre, slug o SKU"
          maxLength={100}
          className="min-h-11 w-full rounded-lg border border-stone-200 bg-white py-2 pr-3 pl-9 text-sm text-ink placeholder:text-stone-400 focus:border-chocolate focus:outline-none"
        />
      </label>
      <button
        type="submit"
        className="min-h-11 rounded-lg bg-ink px-4 text-xs font-semibold text-paper transition-colors hover:bg-espresso"
      >
        Buscar
      </button>
      {filters.query && (
        <Link
          href={adminCatalogHref({ tab: filters.tab })}
          title="Limpiar búsqueda"
          aria-label="Limpiar búsqueda"
          className="inline-flex size-11 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 transition-colors hover:border-stone-400 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </Link>
      )}
    </form>
  );
}

function AdminCatalogPagination({
  filters,
  page,
  pageCount,
  pageSize,
  total,
}: {
  filters: AdminCatalogFilters;
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const linkClass =
    "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 transition-colors hover:border-stone-400 hover:text-ink";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-stone-500">
        Mostrando <span className="tabular font-semibold text-ink">{from}–{to}</span>{" "}
        de <span className="tabular font-semibold text-ink">{total}</span>
      </p>
      {pageCount > 1 && (
        <nav aria-label="Paginación" className="flex items-center gap-2">
          {page > 1 && (
            <Link
              href={adminCatalogHref({ tab: filters.tab, query: filters.query, page: page - 1 })}
              rel="prev"
              className={linkClass}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Anterior
            </Link>
          )}
          <span className="tabular px-1 text-xs text-stone-500">
            Página {page} de {pageCount}
          </span>
          {page < pageCount && (
            <Link
              href={adminCatalogHref({ tab: filters.tab, query: filters.query, page: page + 1 })}
              rel="next"
              className={linkClass}
            >
              Siguiente
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

const EMPTY_TAB_MESSAGES: Record<(typeof ADMIN_CATALOG_TABS)[number]["slug"], string> = {
  activos: "No hay prendas publicadas en la tienda.",
  borradores: "No hay borradores. Las prendas nuevas se crean como borrador hasta que las actives.",
  archivados: "No hay prendas archivadas.",
};

async function CatalogTableContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<AdminCatalogSearchParams>;
}) {
  const filters = parseAdminCatalogFilters(await searchParamsPromise);
  const { products, counts, total, page, pageCount, pageSize } =
    await getAdminCatalogProducts({
      status: filters.status,
      query: filters.query,
      page: filters.page,
    });
  const catalogIsEmpty =
    !filters.query && Object.values(counts).every((count) => count === 0);

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
      <StatusTabs filters={filters} counts={counts} />
      <CatalogSearch filters={filters} />
    </div>
  );

  if (catalogIsEmpty) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-white p-14 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
          <Shirt className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-ink">
          No hay prendas cargadas en el catálogo
        </h2>
        <p className="mt-1 max-w-sm text-xs text-stone-500">
          Comenzá dando de alta tu primer producto asignándole su categoría,
          talles, colores y stock físico.
        </p>
        <Link
          href="/admin/productos/nuevo"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold r text-paper hover:bg-espresso"
        >
          <Plus className="h-4 w-4" />
          Crear Primer Producto
        </Link>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="space-y-6">
        {toolbar}
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <p className="text-base font-medium text-stone-800">
            {filters.query
              ? `No hay resultados para “${filters.query}” en esta pestaña.`
              : EMPTY_TAB_MESSAGES[filters.tab]}
          </p>
          {filters.query && (
            <p className="mt-1 text-xs text-stone-500">
              Probá en otra pestaña: el número al lado de cada una indica
              cuántas coincidencias hay.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toolbar}
      <div className="w-full max-w-full overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-500 ">
              <tr>
                <th className="px-3 py-3.5">Prenda</th>
                <th className="px-3 py-3.5">Categoría</th>
                <th className="px-3 py-3.5">Estado</th>
                <th className="px-3 py-3.5">Precio Actual</th>
                <th className="px-3 py-3.5">Matriz de Variantes</th>
                <th className="px-3 py-3.5 text-right">Stock</th>
                <th className="px-3 py-3.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {products.map((product) => (
                <tr
                  key={product.id}
                  className="align-top transition-colors hover:bg-stone-50/70"
                >
                  {/* 1. Foto y Nombre (con truncado de texto largo) */}
                  <td className="px-3 py-4">
                    <div className="flex min-w-0 max-w-[15rem] items-center gap-3">
                      <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-md border border-stone-200 bg-stone-100">
                        {product.primaryImageUrl ? (
                          <Image
                            src={product.primaryImageUrl}
                            alt={product.name}
                            fill
                            sizes="44px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[9px] text-stone-400 uppercase">
                            N/A
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p
                            title={product.name}
                            className="truncate font-semibold text-ink"
                          >
                            {product.name}
                          </p>
                          <Link
                            href={`/productos/${product.slug}`}
                            target="_blank"
                            title="Ver en tienda pública"
                            className="shrink-0 text-stone-400 transition-colors hover:text-ink"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                        <p
                          title={`/${product.slug}`}
                          className="truncate font-mono text-xs text-stone-400"
                        >
                          /{product.slug}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* 2. Categoría y Colección */}
                  <td className="px-3 py-4">
                    <p
                      title={product.categoryName}
                      className="truncate font-medium text-stone-800"
                    >
                      {product.categoryName}
                    </p>
                    {product.collectionName && (
                      <p
                        title={product.collectionName}
                        className="truncate text-xs text-stone-500"
                      >
                        {product.collectionName}
                      </p>
                    )}
                  </td>

                  {/* 3. Estado */}
                  <td className="px-3 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        product.status === "ACTIVE"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : product.status === "DRAFT"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-stone-300 bg-stone-100 text-stone-600"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          product.status === "ACTIVE"
                            ? "bg-emerald-600"
                            : product.status === "DRAFT"
                              ? "bg-amber-500"
                              : "bg-stone-500"
                        }`}
                      />
                      {product.status}
                    </span>
                  </td>

                  {/* 4. Precio Actual */}
                  <td className="px-3 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold text-ink">
                        {arsFormatter.format(product.basePrice)}
                      </p>
                      {product.discountPercentage > 0 && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          -{product.discountPercentage}%
                        </span>
                      )}
                    </div>
                    {product.compareAtPrice && (
                      <p className="text-xs text-stone-400 line-through">
                        {arsFormatter.format(product.compareAtPrice)}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] text-stone-400">
                      {product.weightInGrams} g • {product.galleryImagesCount}{" "}
                      foto/s
                    </p>
                  </td>

                  {/* 5. Matriz de Variantes (Chips horizontales con flex-wrap gap-2 y alto acotado con overflow-y-auto) */}
                  <td className="px-3 py-4">
                    <div className="flex max-h-28 max-w-[18rem] flex-wrap gap-2 overflow-y-auto pr-1">
                      {product.variants.map((v) => (
                        <span
                          key={v.id}
                          title={`${v.colorName} • Talle ${v.sizeName} (${v.availableStock} disp.) — SKU: ${v.sku}`}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] text-stone-700"
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-stone-300"
                            style={{ backgroundColor: v.colorHex }}
                          />
                          <strong className="font-semibold text-ink">
                            {v.sizeName}
                          </strong>
                          <span className="text-stone-400">•</span>
                          <span>{v.availableStock} u.</span>
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* 6. Stock Consolidado */}
                  <td className="px-3 py-4 text-right whitespace-nowrap">
                    <div className="inline-flex flex-col items-end">
                      <span
                        className={`text-sm font-bold ${
                          product.totalAvailableStock > 0
                            ? "text-ink"
                            : "text-red-600"
                        }`}
                      >
                        {product.totalAvailableStock} disp.
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-stone-500">
                        <Layers className="h-3 w-3 shrink-0" />
                        Fís: {product.totalPhysicalStock} | Res:{" "}
                        {product.totalReservedStock}
                      </span>
                    </div>
                  </td>

                  {/* 7. Acciones Rápidas (Editar / Pausar / Eliminar) */}
                  <td className="px-3 py-4 text-right whitespace-nowrap">
                    <ProductRowActions
                      productId={product.id}
                      productName={product.name}
                      currentStatus={product.status}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <AdminCatalogPagination
        filters={filters}
        page={page}
        pageCount={pageCount}
        pageSize={pageSize}
        total={total}
      />
    </div>
  );
}

export default function AdminProductsPage({
  searchParams,
}: AdminProductsPageProps) {
  return (
    <div className="min-w-0 space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="display text-[clamp(28px,3vw,44px)] text-ink">
            Catálogo de Productos
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Controlá tus prendas activas, precios y el stock consolidado de
            todas sus variantes.
          </p>
        </div>

        <Link
          href="/admin/productos/nuevo"
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold r text-paper transition-colors hover:bg-espresso"
        >
          <Plus className="h-4 w-4" />
          Nuevo Producto
        </Link>
      </header>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-xl bg-stone-200/70" />
        }
      >
        <CatalogTableContent searchParamsPromise={searchParams} />
      </Suspense>
    </div>
  );
}
