import { prisma, type Prisma } from '@flicker/db';
import { syncProductFromVariants } from '@flicker/db/variants';
import { config } from '../lib/config';
import { notFound, ServiceError } from './errors';

export const INVENTORY_PAGE_SIZE = 50;

export async function listInventory(q: { q?: string | null; lowStock?: boolean; includeArchived?: boolean; page: number }) {
  const threshold = config.lowStockThreshold;
  const where: Prisma.ProductWhereInput = {
    ...(q.includeArchived ? {} : { status: { not: 'ARCHIVED' } }),
    ...(q.lowStock ? { stockQuantity: { lte: threshold } } : {}),
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }, { variants: { some: { sku: { contains: q.q, mode: 'insensitive' } } } }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      select: { id: true, name: true, sku: true, status: true, stockQuantity: true, supplierName: true, supplierSku: true, updatedAt: true, _count: { select: { variants: true } } },
      orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * INVENTORY_PAGE_SIZE,
      take: INVENTORY_PAGE_SIZE,
    }),
  ]);
  return { total, items, threshold, page: q.page, pageCount: Math.max(1, Math.ceil(total / INVENTORY_PAGE_SIZE)) };
}

/**
 * Atomically adjusts stock and records a StockMovement with the reason and the admin who made it.
 * Decrements can never take stock below zero. For a product with variants the stock of one variant is
 * adjusted (variantId is required) and the product's total follows.
 */
export async function adjustStock(productId: string, mode: 'increment' | 'decrement' | 'set', quantity: number, actor?: { id: string }, note?: string, variantId?: string | null) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { id: true, stockQuantity: true, _count: { select: { variants: true } } } });
    if (!product) throw notFound('Product');
    if (product._count.variants > 0 && !variantId) throw new ServiceError(400, 'This product has options: choose which variant’s stock to change.', { variantId: ['Choose a variant.'] });
    if (product._count.variants === 0 && variantId) throw notFound('Variant');
    const target = variantId ? await tx.productVariant.findFirst({ where: { id: variantId, productId }, select: { id: true, stockQuantity: true } }) : product;
    if (!target) throw notFound('Variant');
    const where = variantId ? { id: variantId } : { id: productId };
    const model = (variantId ? tx.productVariant : tx.product) as unknown as {
      update(a: { where: { id: string }; data: unknown; select: { stockQuantity: true } }): Promise<{ stockQuantity: number }>;
      updateMany(a: { where: unknown; data: unknown }): Promise<{ count: number }>;
      findUniqueOrThrow(a: { where: { id: string }; select: { stockQuantity: true } }): Promise<{ stockQuantity: number }>;
    };
    let after: number;
    if (mode === 'set') {
      after = (await model.update({ where, data: { stockQuantity: quantity }, select: { stockQuantity: true } })).stockQuantity;
    } else if (mode === 'increment') {
      if (target.stockQuantity + quantity > 1_000_000) throw new ServiceError(400, 'Stock cannot exceed 1,000,000 units.');
      after = (await model.update({ where, data: { stockQuantity: { increment: quantity } }, select: { stockQuantity: true } })).stockQuantity;
    } else {
      const r = await model.updateMany({ where: { ...where, stockQuantity: { gte: quantity } }, data: { stockQuantity: { decrement: quantity } } });
      if (r.count === 0) throw new ServiceError(409, 'Not enough stock to remove that many units.');
      after = (await model.findUniqueOrThrow({ where, select: { stockQuantity: true } })).stockQuantity;
    }
    const change = mode === 'set' ? after - target.stockQuantity : mode === 'increment' ? quantity : -quantity;
    if (change !== 0 || mode === 'set') {
      await tx.stockMovement.create({
        data: { productId, variantId: variantId ?? null, change, quantityAfter: after, reason: mode === 'set' ? 'ADMIN_SET' : mode === 'increment' ? 'ADMIN_INCREASE' : 'ADMIN_DECREASE', note: note || null, adminUserId: actor?.id ?? null },
      });
    }
    if (variantId) {
      const p = await syncProductFromVariants(tx, productId);
      return { id: productId, variantId, stockQuantity: after, productStock: p?.stockQuantity ?? after };
    }
    return { id: productId, stockQuantity: after };
  });
}

export function stockHistory(productId: string, take = 50) {
  return prisma.stockMovement.findMany({ where: { productId }, orderBy: { createdAt: 'desc' }, take, include: { order: { select: { id: true, orderNumber: true } }, variant: { select: { id: true, options: true, sku: true } } } });
}
