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

/** Atomically adjusts stock. Decrements can never take stock below zero. */
export async function adjustStock(productId: string, mode: 'increment' | 'decrement' | 'set', quantity: number) {
  const exists = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!exists) throw notFound('Product');
  if (mode === 'set') {
    return prisma.product.update({ where: { id: productId }, data: { stockQuantity: quantity }, select: { id: true, stockQuantity: true } });
  }
  if (mode === 'increment') {
    const current = await prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { stockQuantity: true } });
    if (current.stockQuantity + quantity > 1_000_000) throw new ServiceError(400, 'Stock cannot exceed 1,000,000 units.');
    return prisma.product.update({ where: { id: productId }, data: { stockQuantity: { increment: quantity } }, select: { id: true, stockQuantity: true } });
  }
  const result = await prisma.product.updateMany({ where: { id: productId, stockQuantity: { gte: quantity } }, data: { stockQuantity: { decrement: quantity } } });
  if (result.count === 0) throw new ServiceError(409, 'Not enough stock to remove that many units.');
  return prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { id: true, stockQuantity: true } });
}
