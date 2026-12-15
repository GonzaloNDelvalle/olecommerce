"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guards";
import { CACHE_TAGS, expireTagsNow } from "@/lib/cache-tags";
import { resolveProductImageUrl } from "@/lib/cloudinary";
import { Prisma, ProductStatus } from "@prisma/client";
import { ADMIN_CATALOG_PAGE_SIZE } from "@/modules/admin/catalog-filters";
import { connectorEnabled } from "@/modules/connector/config";
import {
  createProductFormSchema,
  type CreateProductFormValues,
} from "@/modules/admin/schemas/product-form.schema";

export interface AdminCatalogProductDTO {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  basePrice: number;
  compareAtPrice: number | null;
  discountPercentage: number;
  weightInGrams: number;
  categoryName: string;
  collectionName: string | null;
  primaryImageUrl: string | null;
  galleryImagesCount: number;
  variantsCount: number;
  totalPhysicalStock: number;
  totalReservedStock: number;
  totalAvailableStock: number;
  variants: {
    id: string;
    sku: string;
    sizeName: string;
    colorName: string;
    colorHex: string;
    stock: number;
    reservedStock: number;
    availableStock: number;
    imageUrl: string | null;
  }[];
  createdAt: string;
}

export interface AdminProductFormCatalogsDTO {
  categories: { id: string; name: string }[];
  collections: { id: string; name: string }[];
  sizes: { id: string; name: string; sortOrder: number }[];
  colors: { id: string; name: string; hexCode: string }[];
}

export interface AdminEditableProductDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  basePrice: number;
  compareAtPrice: number | null;
  discountPercentage: number;
  weightInGrams: number;
  categoryId: string;
  collectionId: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  composition: string;
  careGuide: string;
  measurements: string;
  galleryUrls: { url: string }[];
  variants: {
    id: string;
    sizeId: string;
    colorId: string;
    sku: string;
    stock: number;
    imageUrl: string;
  }[];
}

export type CreateAdminProductResult =
  | {
      success: true;
      productId: string;
      slug: string;
    }
  | {
      success: false;
      error: string;
    };

export type AdminProductMutationResult =
  | {
      success: true;
      message: string;
    }
  | {
      success: false;
      error: string;
    };

/**
 * Genera un slug URL-safe a partir del nombre de la prenda.
 */
function slugifyProductName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface AdminCatalogPageDTO {
  products: AdminCatalogProductDTO[];
  /** Cantidad de prendas en cada estado (respetando la búsqueda), para las pestañas. */
  counts: Record<ProductStatus, number>;
  /** Total del estado elegido, para la paginación. */
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}

/**
 * Consulta una página del catálogo filtrada por estado y búsqueda, con la suma
 * consolidada de stock físico, reservado y disponible de sus variantes.
 * El filtro y la paginación se hacen en la base: solo viajan las filas que se
 * muestran.
 */
export async function getAdminCatalogProducts({
  status,
  query,
  page,
}: {
  status: ProductStatus;
  query: string;
  page: number;
}): Promise<AdminCatalogPageDTO> {
  await requireAdmin();

  const pageSize = ADMIN_CATALOG_PAGE_SIZE;
  const searchWhere: Prisma.ProductWhereInput = query
    ? {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { slug: { contains: query, mode: "insensitive" } },
          { variants: { some: { sku: { contains: query, mode: "insensitive" } } } },
        ],
      }
    : {};
  const where: Prisma.ProductWhereInput = { ...searchWhere, status };

  const grouped = await db.product.groupBy({
    by: ["status"],
    where: searchWhere,
    _count: { _all: true },
  });
  const counts: Record<ProductStatus, number> = {
    [ProductStatus.ACTIVE]: 0,
    [ProductStatus.DRAFT]: 0,
    [ProductStatus.ARCHIVED]: 0,
  };
  for (const row of grouped) counts[row.status] = row._count._all;

  const total = counts[status];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Si la página pedida ya no existe (por ejemplo, tras archivar la última
  // prenda de la página), se muestra la última que sí tiene datos.
  const currentPage = Math.min(page, pageCount);

  const products = await db.product.findMany({
    where,
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
    include: {
      category: { select: { name: true } },
      collection: { select: { name: true } },
      images: {
        orderBy: { position: "asc" },
        select: { url: true },
      },
      variants: {
        where: { isActive: true },
        include: {
          size: { select: { name: true, sortOrder: true } },
          color: { select: { name: true, hexCode: true } },
        },
        orderBy: [{ size: { sortOrder: "asc" } }, { color: { name: "asc" } }],
      },
    },
    // El id desempata: sin un orden único, dos prendas con la misma fecha
    // podrían repetirse o saltearse entre páginas.
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });

  const rows = products.map((product) => {
    let totalPhysicalStock = 0;
    let totalReservedStock = 0;
    let totalAvailableStock = 0;

    const mappedVariants = product.variants.map((v) => {
      const available = Math.max(0, v.stock - v.reservedStock);
      totalPhysicalStock += v.stock;
      totalReservedStock += v.reservedStock;
      totalAvailableStock += available;

      return {
        id: v.id,
        sku: v.sku,
        sizeName: v.size.name,
        colorName: v.color.name,
        colorHex: v.color.hexCode,
        stock: v.stock,
        reservedStock: v.reservedStock,
        availableStock: available,
        imageUrl: v.imageUrl ?? null,
      };
    });

    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      status: product.status,
      basePrice: Number(product.basePrice),
      compareAtPrice: product.compareAtPrice
        ? Number(product.compareAtPrice)
        : null,
      discountPercentage: product.discountPercentage,
      weightInGrams: product.weightInGrams,
      categoryName: product.category.name,
      collectionName: product.collection?.name ?? null,
      primaryImageUrl: product.images[0]?.url ?? null,
      galleryImagesCount: product.images.length,
      variantsCount: mappedVariants.length,
      totalPhysicalStock,
      totalReservedStock,
      totalAvailableStock,
      variants: mappedVariants,
      createdAt: product.createdAt.toISOString(),
    };
  });

  return { products: rows, counts, total, page: currentPage, pageCount, pageSize };
}

/**
 * Obtiene los catálogos maestros (Categorías, Colecciones, Talles y Colores)
 * para poblar los selectores del formulario de alta/edición de producto.
 */
export async function getAdminProductFormCatalogs(): Promise<AdminProductFormCatalogsDTO> {
  await requireAdmin();

  const [categories, collections, sizes, colors] = await Promise.all([
    db.category.findMany({
      where: { isActive: true },
      select: { id: true, name: true, parentId: true },
      orderBy: { name: "asc" },
    }),
    db.collection.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.size.findMany({
      select: { id: true, name: true, sortOrder: true },
      orderBy: { sortOrder: "asc" },
    }),
    db.color.findMany({
      select: { id: true, name: true, hexCode: true },
      orderBy: { name: "asc" },
    }),
  ]);

  // "Shorts › Shorts denim": las subcategorías se muestran con su categoría principal
  const nameById = new Map(categories.map((c) => [c.id, c.name]));
  const labeled = categories
    .map((c) => ({
      id: c.id,
      name: c.parentId && nameById.has(c.parentId) ? `${nameById.get(c.parentId)} › ${c.name}` : c.name,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  return {
    categories: labeled,
    collections,
    sizes,
    colors,
  };
}

/**
 * Obtiene los datos actuales de un producto, su galería de imágenes y sus variantes activas por ID
 * para precargar el formulario de edición `/admin/productos/[id]/editar`.
 */
export async function getAdminProductById(
  productId: string
): Promise<AdminEditableProductDTO | null> {
  await requireAdmin();

  const product = await db.product.findUnique({
    where: { id: productId },
    include: {
      images: {
        orderBy: { position: "asc" },
        select: { url: true },
      },
      variants: {
        where: { isActive: true },
        orderBy: [{ size: { sortOrder: "asc" } }, { color: { name: "asc" } }],
        select: {
          id: true,
          sizeId: true,
          colorId: true,
          sku: true,
          stock: true,
          imageUrl: true,
        },
      },
    },
  });

  if (!product) return null;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    basePrice: Number(product.basePrice),
    compareAtPrice: product.compareAtPrice
      ? Number(product.compareAtPrice)
      : null,
    discountPercentage: product.discountPercentage,
    weightInGrams: product.weightInGrams,
    categoryId: product.categoryId,
    collectionId: product.collectionId ?? "",
    status: product.status,
    composition: product.composition ?? "",
    careGuide: product.careGuide ?? "",
    measurements: product.measurements ?? "",
    galleryUrls:
      product.images.length > 0
        ? product.images.map((img) => ({ url: img.url }))
        : [{ url: "" }],
    variants: product.variants.map((v) => ({
      id: v.id,
      sizeId: v.sizeId,
      colorId: v.colorId,
      sku: v.sku,
      stock: v.stock,
      imageUrl: v.imageUrl ?? "",
    })),
  };
}

/**
 * Inserta transaccionalmente un nuevo Producto junto con su galería de imágenes (`ProductImage[]`)
 * y su matriz de Variantes (`ProductVariant[]` con `imageUrl` opcional).
 */
export async function createAdminProduct(
  payload: CreateProductFormValues
): Promise<CreateAdminProductResult> {
  await requireAdmin();

  const parsed = createProductFormSchema.safeParse(payload);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error:
        firstIssue?.message ??
        "Revisá los campos del formulario antes de guardar.",
    };
  }

  const data = parsed.data;
  const baseSlug = slugifyProductName(data.name);

  if (!baseSlug) {
    return {
      success: false,
      error: "El nombre ingresado no permite generar un slug válido.",
    };
  }

  const rawGallerySources = data.galleryUrls
    .map((item) => item.url.trim())
    .filter((url) => url.length > 0);

  try {
    // 1. Subir a Cloudinary todas las fotos de galería y de variantes antes de abrir la transacción SQL
    const [validGalleryUrls, resolvedVariantImageUrls] = await Promise.all([
      Promise.all(
        rawGallerySources.map((src) =>
          resolveProductImageUrl(src)
        )
      ),
      Promise.all(
        data.variants.map((variant) =>
          variant.imageUrl?.trim()
            ? resolveProductImageUrl(variant.imageUrl)
            : Promise.resolve("")
        )
      ),
    ]);

    const created = await db.$transaction(async (tx) => {
      const requestedSkus = data.variants.map((v) =>
        v.sku.trim().toUpperCase()
      );
      const existingVariantSku = await tx.productVariant.findFirst({
        where: {
          sku: { in: requestedSkus },
        },
        select: { sku: true },
      });

      if (existingVariantSku) {
        throw new Error(
          `El código SKU "${existingVariantSku.sku}" ya está asignado a otra variante en el catálogo.`
        );
      }

      const existingSlug = await tx.product.findUnique({
        where: { slug: baseSlug },
        select: { id: true },
      });

      const finalSlug = existingSlug
        ? `${baseSlug}-${Date.now().toString().slice(-4)}`
        : baseSlug;

      const product = await tx.product.create({
        data: {
          name: data.name,
          slug: finalSlug,
          description: data.description,
          basePrice: data.basePrice,
          compareAtPrice: data.compareAtPrice || null,
          discountPercentage: data.discountPercentage,
          weightInGrams: data.weightInGrams,
          categoryId: data.categoryId,
          collectionId: data.collectionId || null,
          status: data.status as ProductStatus,
          composition: data.composition || null,
          careGuide: data.careGuide || null,
          measurements: data.measurements || null,
          variants: {
            create: data.variants.map((variant, idx) => ({
              sizeId: variant.sizeId,
              colorId: variant.colorId,
              sku: variant.sku.trim().toUpperCase(),
              stock: variant.stock,
              reservedStock: 0,
              imageUrl: resolvedVariantImageUrls[idx] || null,
              isActive: true,
            })),
          },
          ...(validGalleryUrls.length > 0
            ? {
                images: {
                  create: validGalleryUrls.map((url, index) => ({
                    url,
                    altText: `${data.name} - Imagen ${index + 1}`,
                    position: index,
                  })),
                },
              }
            : {}),
        },
        select: {
          id: true,
          slug: true,
        },
      });

      return product;
    });

    revalidatePath("/admin/productos");
    revalidatePath("/admin");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      productId: created.id,
      slug: created.slug,
    };
  } catch (error) {
    console.error("[createAdminProduct] Error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo guardar el producto en la base de datos.",
    };
  }
}

/**
 * Actualiza transaccionalmente una prenda existente, su galería de imágenes (1:N)
 * y sincroniza su matriz de variantes (incluyendo `imageUrl` por variante).
 */
export async function updateAdminProduct(
  productId: string,
  payload: CreateProductFormValues
): Promise<AdminProductMutationResult> {
  await requireAdmin();

  const parsed = createProductFormSchema.safeParse(payload);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error:
        firstIssue?.message ??
        "Revisá los campos del formulario antes de actualizar.",
    };
  }

  const data = parsed.data;
  const rawGallerySources = data.galleryUrls
    .map((item) => item.url.trim())
    .filter((url) => url.length > 0);

  try {
    // Subir a Cloudinary las nuevas imágenes en formato Data URI antes de la transacción SQL
    const [validGalleryUrls, resolvedVariantImageUrls] = await Promise.all([
      Promise.all(
        rawGallerySources.map((src) =>
          resolveProductImageUrl(src)
        )
      ),
      Promise.all(
        data.variants.map((variant) =>
          variant.imageUrl?.trim()
            ? resolveProductImageUrl(variant.imageUrl)
            : Promise.resolve("")
        )
      ),
    ]);

    await db.$transaction(async (tx) => {
      const existingProduct = await tx.product.findUnique({
        where: { id: productId },
        include: {
          variants: true,
        },
      });

      if (!existingProduct) {
        throw new Error("El producto que intentás editar no existe.");
      }

      // Con el conector activo, los productos que vienen del sistema de gestión no se editan acá:
      // stock, precio, descuento y variantes los manda el sistema (se pueden cambiar fotos y textos).
      const managed = connectorEnabled() && Boolean(existingProduct.externalKey);
      if (managed) {
        const known = new Set(existingProduct.variants.map((v) => `${v.sizeId}:${v.colorId}`));
        if (data.variants.some((v) => !known.has(`${v.sizeId}:${v.colorId}`))) {
          throw new Error("Las variantes de este producto las gestiona el sistema de gestión: agregalas allá.");
        }
      }

      // 1. Verificar que los SKUs no colisionen con variantes de OTROS productos
      const requestedSkus = data.variants.map((v) =>
        v.sku.trim().toUpperCase()
      );
      const conflictingSku = await tx.productVariant.findFirst({
        where: {
          sku: { in: requestedSkus },
          productId: { not: productId },
        },
        select: { sku: true },
      });

      if (conflictingSku) {
        throw new Error(
          `El código SKU "${conflictingSku.sku}" ya pertenece a otro producto del catálogo.`
        );
      }

      // 2. Actualizar datos base del Producto (incluyendo discountPercentage y weightInGrams)
      await tx.product.update({
        where: { id: productId },
        data: {
          description: data.description,
          name: managed ? existingProduct.name : data.name,
          basePrice: managed ? existingProduct.basePrice : data.basePrice,
          discountPercentage: managed ? existingProduct.discountPercentage : data.discountPercentage,
          categoryId: managed ? existingProduct.categoryId : data.categoryId,
          compareAtPrice: data.compareAtPrice || null,
          weightInGrams: data.weightInGrams,
          collectionId: data.collectionId || null,
          status: data.status as ProductStatus,
          composition: data.composition || null,
          careGuide: data.careGuide || null,
          measurements: data.measurements || null,
        },
      });

      // 3. Reemplazar sincronizadamente la Galería de Imágenes (1 a N en ProductImage)
      await tx.productImage.deleteMany({
        where: { productId },
      });

      if (validGalleryUrls.length > 0) {
        await tx.productImage.createMany({
          data: validGalleryUrls.map((url, index) => ({
            productId,
            url,
            altText: `${data.name} - Imagen ${index + 1}`,
            position: index,
          })),
        });
      }

      // 4. Sincronizar matriz de variantes (upsert por clave compuesta productId_sizeId_colorId)
      const activeComboKeys = new Set<string>();
      const existingByCombo = new Map(
        existingProduct.variants.map((v) => [`${v.sizeId}:${v.colorId}`, v])
      );

      // El stock físico no puede quedar por debajo de las unidades reservadas por
      // órdenes pendientes de pago (la base lo rechaza con un CHECK constraint).
      for (const variant of data.variants) {
        const previous = existingByCombo.get(
          `${variant.sizeId}:${variant.colorId}`
        );
        if (!managed && previous && variant.stock < previous.reservedStock) {
          throw new Error(
            `El SKU ${previous.sku} tiene ${previous.reservedStock} u. reservadas por órdenes pendientes: el stock no puede ser menor a ${previous.reservedStock}.`
          );
        }
      }

      for (let idx = 0; idx < data.variants.length; idx++) {
        const variant = data.variants[idx];
        const resolvedVariantImage = resolvedVariantImageUrls[idx] || null;
        const comboKey = `${variant.sizeId}:${variant.colorId}`;
        activeComboKeys.add(comboKey);

        await tx.productVariant.upsert({
          where: {
            productId_sizeId_colorId: {
              productId,
              sizeId: variant.sizeId,
              colorId: variant.colorId,
            },
          },
          update: {
            sku: variant.sku.trim().toUpperCase(),
            // Con el conector el stock no se pisa desde el formulario: lo maneja el sistema
            stock: managed ? (existingByCombo.get(comboKey)?.stock ?? 0) : variant.stock,
            imageUrl: resolvedVariantImage,
            isActive: managed ? (existingByCombo.get(comboKey)?.isActive ?? true) : true,
          },
          create: {
            productId,
            sizeId: variant.sizeId,
            colorId: variant.colorId,
            sku: variant.sku.trim().toUpperCase(),
            stock: variant.stock,
            reservedStock: 0,
            imageUrl: resolvedVariantImage,
            isActive: true,
          },
        });
      }

      // 5. Desactivar (soft-delete) las variantes previas que fueron quitadas del formulario
      for (const oldVariant of existingProduct.variants) {
        const oldKey = `${oldVariant.sizeId}:${oldVariant.colorId}`;
        if (!managed && !activeComboKeys.has(oldKey) && oldVariant.isActive) {
          // Se conserva solo lo reservado por órdenes pendientes (si se cancelan,
          // la reserva se libera y el stock queda en 0 para una variante inactiva).
          await tx.productVariant.update({
            where: { id: oldVariant.id },
            data: { isActive: false, stock: oldVariant.reservedStock },
          });
        }
      }
    });

    revalidatePath("/admin/productos");
    revalidatePath("/admin");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      message: "Producto, galería y variantes actualizados correctamente.",
    };
  } catch (error) {
    console.error("[updateAdminProduct] Error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo actualizar el producto.",
    };
  }
}

/**
 * Cambia rápidamente el estado de un producto (ej. Pausar a ARCHIVED/DRAFT o Reactivar a ACTIVE).
 */
export async function toggleAdminProductStatus(
  productId: string,
  nextStatus: ProductStatus
): Promise<AdminProductMutationResult> {
  await requireAdmin();

  try {
    await db.product.update({
      where: { id: productId },
      data: { status: nextStatus },
    });

    revalidatePath("/admin/productos");
    revalidatePath("/admin");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      message: `Estado actualizado a ${nextStatus}.`,
    };
  } catch (error) {
    console.error("[toggleAdminProductStatus] Error:", error);
    return {
      success: false,
      error: "No se pudo cambiar el estado del producto.",
    };
  }
}

/**
 * Baja de Producto:
 * - Si la prenda NO tiene órdenes históricas asociadas, la elimina físicamente de la base de datos.
 * - Si la prenda YA tiene ventas históricas (protegidas por onDelete: Restrict en OrderItem),
 *   aplica automáticamente un Soft Delete (status = ARCHIVED e inactiva sus variantes) para preservar
 *   la integridad contable.
 */
export async function deleteOrArchiveAdminProduct(
  productId: string
): Promise<AdminProductMutationResult> {
  await requireAdmin();

  try {
    const orderItemsCount = await db.orderItem.count({
      where: {
        variant: {
          productId,
        },
      },
    });

    if (orderItemsCount > 0) {
      await db.$transaction([
        db.product.update({
          where: { id: productId },
          data: { status: ProductStatus.ARCHIVED },
        }),
        // stock = reserved_stock: respeta las reservas de órdenes pendientes
        db.$executeRaw`
          UPDATE "product_variants"
          SET "is_active" = false, "stock" = "reserved_stock", "updated_at" = NOW()
          WHERE "product_id" = ${productId}::uuid
        `,
      ]);

      revalidatePath("/admin/productos");
      revalidatePath("/admin");
      expireTagsNow(CACHE_TAGS.catalog);

      return {
        success: true,
        message:
          "La prenda posee órdenes históricas asociadas: se archivó (Soft Delete) para proteger el historial contable.",
      };
    }

    await db.product.delete({
      where: { id: productId },
    });

    revalidatePath("/admin/productos");
    revalidatePath("/admin");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      message: "Producto eliminado definitivamente del catálogo.",
    };
  } catch (error) {
    console.error("[deleteOrArchiveAdminProduct] Error:", error);
    return {
      success: false,
      error: "Ocurrió un error al intentar dar de baja el producto.",
    };
  }
}
