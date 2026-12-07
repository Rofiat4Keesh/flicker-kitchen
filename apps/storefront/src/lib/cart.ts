import { z } from 'zod';
import { prisma } from './prisma';
import type { Currency } from './products';

export const MAX_QTY_PER_LINE = 20;

export const quoteInput = z.object({
  items: z
    .array(z.object({ productId: z.string().trim().min(1).max(64), quantity: z.coerce.number().int().min(1).max(MAX_QTY_PER_LINE) }))
    .max(50),
});

export type QuoteLine = {
  productId: string; slug: string; name: string; image: string | null; imageAlt: string;
  unitPrice: number; currency: Currency; quantity: number; lineTotal: number;
  /** false when the product is out of stock or the requested quantity cannot be supplied */
  available: boolean;
};

/**
 * Prices a cart on the SERVER from the database. The browser only stores product ids and
 * quantities; prices sent by the browser are never trusted. Products that are no longer active
 * are reported in `removed`. Exact stock levels are never returned.
 */
export async function quoteCart(items: { productId: string; quantity: number }[]) {
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.productId, Math.min(MAX_QTY_PER_LINE, (merged.get(i.productId) ?? 0) + i.quantity));
  const ids = [...merged.keys()];
  const products = ids.length
    ? await prisma.product.findMany({
        where: { id: { in: ids }, status: 'ACTIVE' },
        select: { id: true, slug: true, name: true, priceAmount: true, priceCurrency: true, stockQuantity: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } } },
      })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: QuoteLine[] = [];
  for (const [productId, quantity] of merged) {
    const p = byId.get(productId);
    if (!p) continue;
    const unitPrice = Number(p.priceAmount.toString());
    lines.push({
      productId, slug: p.slug, name: p.name, image: p.images[0]?.url ?? null, imageAlt: p.images[0]?.alt ?? p.name,
      unitPrice, currency: p.priceCurrency, quantity, lineTotal: Math.round(unitPrice * quantity * 100) / 100,
      available: p.stockQuantity >= quantity,
    });
  }
  const subtotals: Partial<Record<Currency, number>> = {};
  for (const l of lines) subtotals[l.currency] = Math.round(((subtotals[l.currency] ?? 0) + l.lineTotal) * 100) / 100;
  return { lines, subtotals, removed: ids.filter((id) => !byId.has(id)), itemCount: lines.reduce((n, l) => n + l.quantity, 0) };
}
