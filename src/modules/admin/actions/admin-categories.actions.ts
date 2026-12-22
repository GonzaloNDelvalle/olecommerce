"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guards";
import { CACHE_TAGS, expireTagsNow } from "@/lib/cache-tags";
import { categorySlugCandidates } from "../category-slug";

export interface AdminCategoryDTO {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  productsCount: number;
  /** Categoría principal (null si es una categoría principal). */
  parentId: string | null;
  parentName: string | null;
  childrenCount: number;
  createdAt: string;
}

export type AdminCategoryMutationResult =
  | {
      success: true;
      message: string;
    }
  | {
      success: false;
      error: string;
    };

const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre de la categoría debe tener al menos 2 caracteres")
    .max(100, "El nombre no puede superar los 100 caracteres"),
  description: z
    .string()
    .trim()
    .max(300, "La descripción no puede superar los 300 caracteres")
    .optional()
    .or(z.literal("")),
  parentId: z.string().uuid().nullable().optional(),
});

function slugifyCategoryName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Obtiene todas las categorías registradas en la base de datos junto con la cantidad
 * de productos asociados a cada una.
 */
export async function getAdminCategories(): Promise<AdminCategoryDTO[]> {
  await requireAdmin();

  const categories = await db.category.findMany({
    include: {
      _count: {
        select: { products: true, children: true },
      },
      parent: { select: { name: true } },
    },
    orderBy: { name: "asc" },
  });

  const rows = categories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    isActive: cat.isActive,
    productsCount: cat._count.products,
    parentId: cat.parentId,
    parentName: cat.parent?.name ?? null,
    childrenCount: cat._count.children,
    createdAt: cat.createdAt.toISOString(),
  }));

  // Cada categoría principal seguida de sus subcategorías
  const parents = rows.filter((row) => !row.parentId);
  const ordered = parents.flatMap((parent) => [parent, ...rows.filter((row) => row.parentId === parent.id)]);
  const orphans = rows.filter((row) => row.parentId && !parents.some((p) => p.id === row.parentId));
  return [...ordered, ...orphans];
}

/**
 * Crea una nueva categoría generando su slug automáticamente.
 */
export async function createAdminCategory(input: {
  name: string;
  description?: string;
  /** Si se indica, se crea como subcategoría de esa categoría principal. */
  parentId?: string | null;
}): Promise<AdminCategoryMutationResult> {
  await requireAdmin();

  const parsed = createCategorySchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Revisá los datos de la categoría ingresada.",
    };
  }

  const { name, description, parentId } = parsed.data;
  const baseSlug = slugifyCategoryName(name);

  if (!baseSlug) {
    return {
      success: false,
      error: "El nombre ingresado no permite generar un slug válido.",
    };
  }

  try {
    let parentSlug: string | null = null;
    if (parentId) {
      // Un solo nivel: la categoría padre tiene que ser principal
      const parent = await db.category.findUnique({
        where: { id: parentId },
        select: { parentId: true, name: true, slug: true },
      });
      if (!parent) {
        return { success: false, error: "La categoría principal elegida no existe." };
      }
      if (parent.parentId) {
        return {
          success: false,
          error: "Solo se permite un nivel de subcategorías: elegí una categoría principal.",
        };
      }
      const sameName = await db.category.findFirst({
        where: { parentId, name: { equals: name, mode: "insensitive" } },
        select: { id: true },
      });
      if (sameName) {
        return {
          success: false,
          error: `"${parent.name}" ya tiene una subcategoría llamada "${name}".`,
        };
      }
      parentSlug = parent.slug;
    }

    // El slug es único en toda la tienda: una subcategoría con nombre repetido toma el de su principal
    // como prefijo ("Short" dentro de "Denim" → "denim-short").
    let slug: string | null = null;
    for (const candidate of categorySlugCandidates(baseSlug, parentSlug)) {
      const taken = await db.category.findUnique({ where: { slug: candidate }, select: { id: true } });
      if (!taken) {
        slug = candidate;
        break;
      }
    }

    if (!slug) {
      return {
        success: false,
        error: parentId
          ? `Ya existe una categoría con el identificador "${parentSlug}-${baseSlug}". Probá con otro nombre.`
          : `Ya existe una categoría llamada "${name}". Si querés usarla dentro de otra, creala como subcategoría.`,
      };
    }

    await db.category.create({
      data: {
        name,
        slug,
        description: description || null,
        isActive: true,
        parentId: parentId || null,
      },
    });

    revalidatePath("/admin/categorias");
    revalidatePath("/admin/productos/nuevo");
    revalidatePath("/");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      message: `Categoría "${name}" creada exitosamente.`,
    };
  } catch (error) {
    console.error("[createAdminCategory] Error:", error);
    return {
      success: false,
      error: "No se pudo crear la categoría en la base de datos.",
    };
  }
}

/**
 * Elimina una categoría por su ID si no posee productos vinculados.
 */
export async function deleteAdminCategory(
  categoryId: string
): Promise<AdminCategoryMutationResult> {
  await requireAdmin();

  try {
    const category = await db.category.findUnique({
      where: { id: categoryId },
      include: {
        _count: {
          select: { products: true, children: true },
        },
      },
    });

    if (!category) {
      return {
        success: false,
        error: "La categoría que intentás eliminar no existe.",
      };
    }

    if (category._count.children > 0) {
      return {
        success: false,
        error: `No se puede eliminar "${category.name}" porque tiene ${category._count.children} subcategoría(s). Eliminá o movelas primero.`,
      };
    }

    if (category._count.products > 0) {
      return {
        success: false,
        error: `No se puede eliminar "${category.name}" porque tiene ${category._count.products} producto(s) asociado(s). Reasigná esas prendas a otra categoría primero.`,
      };
    }

    await db.category.delete({
      where: { id: categoryId },
    });

    revalidatePath("/admin/categorias");
    revalidatePath("/admin/productos/nuevo");
    revalidatePath("/");
    expireTagsNow(CACHE_TAGS.catalog);

    return {
      success: true,
      message: `Categoría "${category.name}" eliminada correctamente.`,
    };
  } catch (error) {
    console.error("[deleteAdminCategory] Error:", error);
    return {
      success: false,
      error: "Ocurrió un error al intentar eliminar la categoría.",
    };
  }
}
