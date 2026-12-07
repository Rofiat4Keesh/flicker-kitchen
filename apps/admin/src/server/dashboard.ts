import { prisma, type OrderStatus } from '@flicker/db';
import { config } from '../lib/config';

export const ORDER_STATUSES: OrderStatus[] = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'];

export async function getDashboard() {
  const threshold = config.lowStockThreshold;
  const lowStockWhere = { status: { not: 'ARCHIVED' as const }, stockQuantity: { lte: threshold } };
  const [byStatus, productsByStatus, lowStockCount, lowStock, recentOrders, customerCount, categoryCount] = await Promise.all([
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.product.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.product.count({ where: lowStockWhere }),
    prisma.product.findMany({ where: lowStockWhere, orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }], take: 8, select: { id: true, name: true, sku: true, stockQuantity: true, status: true } }),
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { customer: { select: { email: true, firstName: true, lastName: true } } } }),
    prisma.customer.count(),
    prisma.category.count(),
  ]);
  const orderCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, byStatus.find((b) => b.status === s)?._count._all ?? 0])) as Record<OrderStatus, number>;
  const productCounts = { DRAFT: 0, ACTIVE: 0, ARCHIVED: 0, ...Object.fromEntries(productsByStatus.map((p) => [p.status, p._count._all])) };
  return {
    threshold,
    orderCounts,
    totalOrders: Object.values(orderCounts).reduce((a, b) => a + b, 0),
    productCounts,
    lowStockCount,
    lowStock,
    recentOrders,
    customerCount,
    categoryCount,
  };
}
