import { Prisma } from "@prisma/client";
import { z } from "zod";
import { CACHE_TAGS, revalidateTagsSoon } from "@/lib/cache-tags";
import { Abort, fail, ok, type Reply } from "./respond";
import { mostCommon, slugify } from "./catalog-utils";
import { categorySlugCandidates } from "@/modules/admin/category-slug";

type Tx = Prisma.TransactionClient;

const money = z.string().regex(/^\d+(\.\d{1,2})?$/);
const upsertSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.object({ name: z.string().trim().min(1).max(100), parent: z.string().trim().min(1).max(100).nullable().optional() }),
  discountPercentage: z.number().int().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
  variants: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(100),
        attribute1: z.string().trim().min(1).max(20),
        attribute2: z.object({ name: z.string().trim().min(1).max(50), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
        listPrice: money,
        cashPrice: money,
        isActive: z.boolean(),
      })
    )
    .min(1)
    .max(200),
});

async function uniqueSlug(tx: Tx, table: "product" | "category", base: string, ownId?: string): Promise<string> {
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const found =
      table === "product"
        ? await tx.product.findUnique({ where: { slug }, select: { id: true } })
        : await tx.category.findUnique({ where: { slug }, select: { id: true } });
    if (!found || found.id === ownId) return slug;
  }
  return `${base}-${Date.now()}`;
}

async function categoryByName(tx: Tx, name: string, parentId: string | null): Promise<string> {
  const found = await tx.category.findFirst({ where: { name: { equals: name, mode: "insensitive" }, parentId }, select: { id: true } });
  if (found) return found.id;
  // Una subcategoría con nombre repetido toma el slug de su principal como prefijo ("denim-short")
  const base = slugify(name);
  const parentSlug = parentId ? (await tx.category.findUnique({ where: { id: parentId }, select: { slug: true } }))?.slug : null;
  let slug: string | null = null;
  for (const candidate of categorySlugCandidates(base, parentSlug)) {
    if (!(await tx.category.findUnique({ where: { slug: candidate }, select: { id: true } }))) {
      slug = candidate;
      break;
    }
  }
  slug ??= await uniqueSlug(tx, "category", parentSlug ? `${parentSlug}-${base}` : base);
  return (await tx.category.create({ data: { name, slug, parentId }, select: { id: true } })).id;
}

/** `PUT /products/{externalKey}`: alta o edición desde el sistema. Nunca toca stock, fotos, textos ni estado de publicación. */
export async function upsertProduct(tx: Tx, externalKey: string, body: unknown, later: (fn: () => Promise<unknown>) => void): Promise<Reply> {
  const p = upsertSchema.safeParse(body);
  if (!p.success) return fail(400, "INVALID_PAYLOAD", "Datos inválidos", p.error.issues.slice(0, 5));
  const d = p.data;
  const skus = d.variants.map((v) => v.sku.toUpperCase());
  if (new Set(skus).size !== skus.length) return fail(400, "INVALID_PAYLOAD", "SKU repetidos en el producto");

  const parentId = d.category.parent ? await categoryByName(tx, d.category.parent, null) : null;
  const categoryId = await categoryByName(tx, d.category.name, parentId);
  const basePrice = mostCommon(d.variants.map((v) => Number(v.listPrice)));

  let product = await tx.product.findUnique({ where: { externalKey }, select: { id: true } });
  if (!product) {
    // Un SKU ya existente en otro producto de la web no se puede reasignar
    const clash = await tx.productVariant.findMany({ where: { sku: { in: skus } }, select: { sku: true } });
    if (clash.length) throw new Abort(fail(409, "INVALID_PAYLOAD", "Hay SKU que ya existen en la web en otro producto", clash.map((c) => ({ sku: c.sku }))));
    product = await tx.product.create({
      data: {
        externalKey,
        name: d.name,
        slug: await uniqueSlug(tx, "product", slugify(d.name)),
        description: "",
        basePrice,
        discountPercentage: d.discountPercentage,
        categoryId,
        status: "DRAFT",
      },
      select: { id: true },
    });
  } else {
    await tx.product.update({ where: { id: product.id }, data: { name: d.name, basePrice, discountPercentage: d.discountPercentage, categoryId } });
  }

  const existing = await tx.productVariant.findMany({ where: { productId: product.id }, select: { id: true, sku: true } });
  const bySku = new Map(existing.map((v) => [v.sku.toUpperCase(), v.id]));
  const out: { sku: string; variantId: string }[] = [];

  for (const v of d.variants) {
    const sku = v.sku.toUpperCase();
    let size = await tx.size.findUnique({ where: { name: v.attribute1 }, select: { id: true } });
    if (!size) {
      const max = await tx.size.aggregate({ _max: { sortOrder: true } });
      size = await tx.size.create({ data: { name: v.attribute1, sortOrder: (max._max.sortOrder ?? 0) + 1 }, select: { id: true } });
    }
    const hex = v.attribute2.hex.toUpperCase();
    const color = await tx.color.upsert({ where: { name: v.attribute2.name }, create: { name: v.attribute2.name, hexCode: hex }, update: { hexCode: hex }, select: { id: true } });
    const data = {
      sizeId: size.id,
      colorId: color.id,
      priceOverride: Number(v.listPrice) === basePrice ? null : v.listPrice,
      cashPrice: v.cashPrice,
      isActive: v.isActive,
    };
    const id = bySku.get(sku);
    if (id) {
      await tx.productVariant.update({ where: { id }, data });
      out.push({ sku, variantId: id });
    } else {
      try {
        const created = await tx.productVariant.create({ data: { ...data, sku, productId: product.id, stock: 0 }, select: { id: true } });
        out.push({ sku, variantId: created.id });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
          throw new Abort(fail(409, "INVALID_PAYLOAD", `Ya hay una variante ${v.attribute1} / ${v.attribute2.name} en este producto`, [{ sku }]));
        throw e;
      }
    }
  }

  // Las variantes que el sistema ya no manda se desactivan (sin tocar su stock)
  const keep = new Set(skus);
  const gone = existing.filter((e) => !keep.has(e.sku.toUpperCase())).map((e) => e.id);
  if (gone.length) await tx.productVariant.updateMany({ where: { id: { in: gone } }, data: { isActive: false } });

  const productId = product.id;
  later(async () => revalidateTagsSoon(CACHE_TAGS.catalog, CACHE_TAGS.categories, CACHE_TAGS.product(productId)));
  return ok({ productId, variants: out });
}
