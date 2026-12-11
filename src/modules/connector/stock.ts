import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidateStockForVariants } from "@/lib/cache-tags";
import { Abort, fail, ok, type Reply } from "./respond";

type Tx = Prisma.TransactionClient;
type Later = (fn: () => Promise<unknown>) => void;

const takeSchema = z.object({
  reference: z.object({ type: z.string(), id: z.string() }).passthrough(),
  lines: z.array(z.object({ sku: z.string().min(1), quantity: z.number().int().positive() })).min(1).max(200),
});
const adjustSchema = z.object({
  reference: z.object({ type: z.string(), id: z.string() }).passthrough(),
  lines: z.array(z.object({ sku: z.string().min(1), delta: z.number().int() })).min(1).max(500),
});

const upper = (s: string) => s.trim().toUpperCase();

/** Suma líneas repetidas del mismo SKU. */
function mergeBySku<T extends { sku: string }>(lines: T[], key: "quantity" | "delta"): { sku: string; n: number }[] {
  const m = new Map<string, number>();
  for (const l of lines) m.set(upper(l.sku), (m.get(upper(l.sku)) ?? 0) + (l as unknown as Record<string, number>)[key]);
  return [...m].map(([sku, n]) => ({ sku, n }));
}

async function variantsBySku(tx: Tx, skus: string[]) {
  const rows = await tx.productVariant.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true } });
  const found = new Map(rows.map((r) => [r.sku.toUpperCase(), r.id]));
  const missing = skus.filter((s) => !found.has(s));
  if (missing.length) throw new Abort(fail(404, "UNKNOWN_SKU", "SKU inexistente", missing.map((sku) => ({ sku }))));
  return found;
}

async function stockOf(tx: Tx, skus: string[]) {
  const rows = await tx.productVariant.findMany({ where: { sku: { in: skus } }, select: { sku: true, stock: true, reservedStock: true } });
  return rows.map((r) => ({ sku: r.sku, stock: r.stock, reservedStock: r.reservedStock }));
}

/** Venta en el local o por Instagram: descuenta stock disponible (respetando reservas). Todo o nada. */
export async function stockTake(tx: Tx, body: unknown, later: Later): Promise<Reply> {
  const p = takeSchema.safeParse(body);
  if (!p.success) return fail(400, "INVALID_PAYLOAD", "Datos inválidos", p.error.issues.slice(0, 5));
  const lines = mergeBySku(p.data.lines, "quantity");
  const ids = await variantsBySku(tx, lines.map((l) => l.sku));
  const short: { sku: string; requested: number; available: number }[] = [];
  for (const l of lines) {
    const id = ids.get(l.sku)!;
    const n = await tx.$executeRaw`
      UPDATE "product_variants"
      SET "stock" = "stock" - ${l.n}, "updated_at" = NOW()
      WHERE "id" = ${id}::uuid AND "is_active" = true AND "stock" - "reserved_stock" >= ${l.n}`;
    if (n !== 1) {
      const cur = await tx.productVariant.findUnique({ where: { id }, select: { stock: true, reservedStock: true } });
      short.push({ sku: l.sku, requested: l.n, available: Math.max(0, (cur?.stock ?? 0) - (cur?.reservedStock ?? 0)) });
    }
  }
  if (short.length) throw new Abort(fail(409, "INSUFFICIENT_STOCK", "Stock insuficiente", short));
  const ids2 = [...ids.values()];
  later(() => revalidateStockForVariants(ids2));
  return ok({ lines: await stockOf(tx, lines.map((l) => l.sku)) });
}

/** Compras, ajustes, mermas, devoluciones: suma o resta unidades. Nunca deja el stock bajo las reservas. */
export async function stockAdjust(tx: Tx, body: unknown, later: Later): Promise<Reply> {
  const p = adjustSchema.safeParse(body);
  if (!p.success) return fail(400, "INVALID_PAYLOAD", "Datos inválidos", p.error.issues.slice(0, 5));
  const lines = mergeBySku(p.data.lines, "delta");
  const ids = await variantsBySku(tx, lines.map((l) => l.sku));
  const bad: { sku: string; requested: number }[] = [];
  for (const l of lines) {
    const id = ids.get(l.sku)!;
    const n = await tx.$executeRaw`
      UPDATE "product_variants"
      SET "stock" = "stock" + ${l.n}, "updated_at" = NOW()
      WHERE "id" = ${id}::uuid AND "stock" + ${l.n} >= "reserved_stock" AND "stock" + ${l.n} >= 0`;
    if (n !== 1) bad.push({ sku: l.sku, requested: l.n });
  }
  if (bad.length) throw new Abort(fail(409, "BELOW_RESERVED", "El stock quedaría por debajo de lo reservado", bad));
  const ids2 = [...ids.values()];
  later(() => revalidateStockForVariants(ids2));
  return ok({ lines: await stockOf(tx, lines.map((l) => l.sku)) });
}

export async function stockQuery(db: Tx, skus: string[] | null) {
  const rows = await db.productVariant.findMany({
    where: skus ? { sku: { in: skus } } : undefined,
    select: { sku: true, stock: true, reservedStock: true, isActive: true },
    orderBy: { sku: "asc" },
  });
  return { items: rows, generatedAt: new Date().toISOString() };
}
