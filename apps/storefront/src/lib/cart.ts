import { z } from 'zod';
import { parseOptions, variantLabel } from '@flicker/db/variants';
import { prisma } from './prisma';
import type { Currency } from './products';

export const MAX_QTY_PER_LINE = 20;

const id = z.string().trim().min(1).max(64);
export const cartItem = z.object({ productId: id, variantId: id.nullable().optional(), quantity: z.coerce.number().int().min(1).max(MAX_QTY_PER_LINE) });
export const quoteInput = z.object({ items: z.array(cartItem).max(50) });

/** Same key as the browser cart uses: the product id, plus ":variantId" for a chosen variant. */
export const lineKey = (productId: string, variantId?: string | null) => (variantId ? `${productId}:${variantId}` : productId);

export type QuoteLine = {
  key: string; productId: string; variantId: string | null; slug: string; name: string;
  /** e.g. "Red / L" for a variant. */
  variantLabel: string | null;
  image: string | null; imageAlt: string;
  unitPrice: number; currency: Currency; quantity: number; lineTotal: number;
  /** false when the product is out of stock or the requested quantity cannot be supplied */
  available: boolean;
  /** The product has options and none was chosen (e.g. saved from a list): the customer must pick one on its page. */
  needsOption: boolean;
};

type Item = { productId: string; variantId?: string | null; quantity: number };

const variantSelect = { id: true, productId: true, options: true, priceAmount: true, stockQuantity: true, isActive: true, image: { select: { url: true, alt: true } } } as const;

/**
 * Prices a cart on the SERVER from the database. The browser only stores product ids, variant ids and
 * quantities; prices sent by the browser are never trusted. Lines that are no longer sold are listed in
 * `removed` (by line key). A line for a product that was grouped into another one as a variant is listed
 * in `moved` with the new product and variant, so the cart can follow it. Exact stock is never returned.
 */
export async function quoteCart(items: Item[]) {
  const merged = new Map<string, Item>();
  for (const i of items) {
    const key = lineKey(i.productId, i.variantId);
    const prev = merged.get(key);
    merged.set(key, { productId: i.productId, variantId: i.variantId ?? null, quantity: Math.min(MAX_QTY_PER_LINE, (prev?.quantity ?? 0) + i.quantity) });
  }
  const productIds = [...new Set([...merged.values()].map((i) => i.productId))];
  const products = productIds.length
    ? await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true, slug: true, name: true, status: true, mergedIntoId: true, optionNames: true, priceAmount: true, priceCurrency: true, stockQuantity: true,
          images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
          variants: { select: variantSelect },
        },
      })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));

  // Listings grouped into another product: follow them to the variant they became.
  const moved: { from: string; productId: string; variantId: string }[] = [];
  const mergedAway = products.filter((p) => p.status === 'ARCHIVED' && p.mergedIntoId);
  if (mergedAway.length) {
    const targets = await prisma.productVariant.findMany({ where: { sourceProductId: { in: mergedAway.map((p) => p.id) }, isActive: true, product: { status: 'ACTIVE' } }, select: { id: true, productId: true, sourceProductId: true } });
    for (const [key, it] of merged) {
      const t = targets.find((v) => v.sourceProductId === it.productId);
      if (t && !it.variantId) moved.push({ from: key, productId: t.productId, variantId: t.id });
    }
  }

  const lines: QuoteLine[] = [];
  const removed: string[] = [];
  for (const [key, it] of merged) {
    const p = byId.get(it.productId);
    if (!p || p.status !== 'ACTIVE') { if (!moved.some((m) => m.from === key)) removed.push(key); continue; }
    const base = { key, productId: p.id, slug: p.slug, name: p.name, currency: p.priceCurrency, quantity: it.quantity };
    const mainImage = p.images[0];
    if (p.variants.length) {
      if (!it.variantId) {
        // Saved without an option (e.g. from the wishlist): show from-price, ask for a choice.
        const unitPrice = Number(p.priceAmount.toString());
        lines.push({ ...base, variantId: null, variantLabel: null, image: mainImage?.url ?? null, imageAlt: mainImage?.alt ?? p.name, unitPrice, lineTotal: Math.round(unitPrice * it.quantity * 100) / 100, available: false, needsOption: true });
        continue;
      }
      const v = p.variants.find((x) => x.id === it.variantId && x.isActive);
      if (!v) { removed.push(key); continue; }
      const unitPrice = Number(v.priceAmount.toString());
      const label = variantLabel(p.optionNames, parseOptions(v.options, p.optionNames));
      lines.push({
        ...base, variantId: v.id, variantLabel: label || null,
        image: v.image?.url ?? mainImage?.url ?? null, imageAlt: v.image?.alt ?? mainImage?.alt ?? p.name,
        unitPrice, lineTotal: Math.round(unitPrice * it.quantity * 100) / 100, available: v.stockQuantity >= it.quantity, needsOption: false,
      });
      continue;
    }
    if (it.variantId) { removed.push(key); continue; } // the chosen variant no longer exists
    const unitPrice = Number(p.priceAmount.toString());
    lines.push({
      ...base, variantId: null, variantLabel: null, image: mainImage?.url ?? null, imageAlt: mainImage?.alt ?? p.name,
      unitPrice, lineTotal: Math.round(unitPrice * it.quantity * 100) / 100, available: p.stockQuantity >= it.quantity, needsOption: false,
    });
  }
  const subtotals: Partial<Record<Currency, number>> = {};
  for (const l of lines) if (!l.needsOption) subtotals[l.currency] = Math.round(((subtotals[l.currency] ?? 0) + l.lineTotal) * 100) / 100;
  return { lines, subtotals, removed, moved, itemCount: lines.filter((l) => !l.needsOption).reduce((n, l) => n + l.quantity, 0) };
}
