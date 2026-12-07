import { prisma, type Prisma } from '@flicker/db';
import { config } from '../lib/config';
import { notFound, ServiceError } from './errors';

export const INVENTORY_PAGE_SIZE = 50;

export async function listInventory(q: { q?: string | null; lowStock?: boolean; includeArchived?: boolean; page: number }) {
  const threshold = config.lowStockThreshold;
  const where: Prisma.ProductWhereInput = {
    ...(q.includeArchived ? {} : { status: { not: 'ARCHIVED' } }),
    ...(q.lowStock ? { stockQuantity: { lte: threshold } } : {}),
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      select: { id: true, name: true, sku: true, status: true, stockQuantity: true, supplierName: true, supplierSku: true, updatedAt: true },
      orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * INVENTORY_PAGE_SIZE,
      take: INVENTORY_PAGE_SIZE,
    }),
  ]);
  return { total, items, threshold, page: q.page, pageCount: Math.max(1, Math.ceil(total / INVENTORY_PAGE_SIZE)) };
}

/**
 * Atomically adjusts stock and records a StockMovement with the reason and the admin who made it.
 * Decrements can never take stock below zero.
 */
export async function adjustStock(productId: string, mode: 'increment' | 'decrement' | 'set', quantity: number, actor?: { id: string }, note?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.product.findUnique({ where: { id: productId }, select: { id: true, stockQuantity: true } });
    if (!current) throw notFound('Product');
    let updated: { id: string; stockQuantity: number };
    if (mode === 'set') {
      updated = await tx.product.update({ where: { id: productId }, data: { stockQuantity: quantity }, select: { id: true, stockQuantity: true } });
    } else if (mode === 'increment') {
      if (current.stockQuantity + quantity > 1_000_000) throw new ServiceError(400, 'Stock cannot exceed 1,000,000 units.');
      updated = await tx.product.update({ where: { id: productId }, data: { stockQuantity: { increment: quantity } }, select: { id: true, stockQuantity: true } });
    } else {
      const r = await tx.product.updateMany({ where: { id: productId, stockQuantity: { gte: quantity } }, data: { stockQuantity: { decrement: quantity } } });
      if (r.count === 0) throw new ServiceError(409, 'Not enough stock to remove that many units.');
      updated = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { id: true, stockQuantity: true } });
    }
    const change = mode === 'set' ? updated.stockQuantity - current.stockQuantity : mode === 'increment' ? quantity : -quantity;
    if (change !== 0 || mode === 'set') {
      await tx.stockMovement.create({
        data: { productId, change, quantityAfter: updated.stockQuantity, reason: mode === 'set' ? 'ADMIN_SET' : mode === 'increment' ? 'ADMIN_INCREASE' : 'ADMIN_DECREASE', note: note || null, adminUserId: actor?.id ?? null },
      });
    }
    return updated;
  });
}

export function stockHistory(productId: string, take = 50) {
  return prisma.stockMovement.findMany({ where: { productId }, orderBy: { createdAt: 'desc' }, take, include: { order: { select: { id: true, orderNumber: true } } } });
}
