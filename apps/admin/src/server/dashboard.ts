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

/**
 * Sales figures for a period, from real orders only. "Placed" values include unpaid orders (live payments
 * are disabled) and exclude cancelled ones; "paid" counts only orders with a successful payment.
 * Amounts are grouped per currency and never converted.
 */
export async function getAnalytics(days: number) {
  const since = new Date(Date.now() - days * 86400_000);
  const placedWhere = { createdAt: { gte: since }, status: { not: 'CANCELLED' as const } };
  const [placed, paid, cancelled, top, newCustomers, registered, pendingReviews, weekly] = await Promise.all([
    prisma.order.groupBy({ by: ['currency'], where: placedWhere, _count: { _all: true }, _sum: { total: true } }),
    prisma.order.groupBy({ by: ['currency'], where: { createdAt: { gte: since }, paymentStatus: 'SUCCESSFUL' }, _count: { _all: true }, _sum: { total: true } }),
    prisma.order.count({ where: { createdAt: { gte: since }, status: 'CANCELLED' } }),
    prisma.orderItem.groupBy({ by: ['productId', 'productName'], where: { order: placedWhere }, _sum: { quantity: true, lineTotal: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 8 }),
    prisma.customer.count({ where: { createdAt: { gte: since } } }),
    prisma.customer.count({ where: { passwordHash: { not: null } } }),
    prisma.review.count({ where: { status: 'PENDING' } }),
    prisma.$queryRaw<{ week: Date; orders: bigint }[]>`
      SELECT date_trunc('week', "createdAt") AS week, COUNT(*)::bigint AS orders
      FROM "Order" WHERE "createdAt" >= ${since} AND status <> 'CANCELLED'
      GROUP BY 1 ORDER BY 1 DESC`,
  ]);
  const money = (rows: { currency: import('@flicker/db/currency').CurrencyCode; _count: { _all: number }; _sum: { total: unknown } }[]) =>
    rows.map((r) => ({ currency: r.currency, count: r._count._all, total: Number(String(r._sum.total ?? 0)) }));
  return {
    days,
    placed: money(placed),
    paid: money(paid),
    cancelled,
    topProducts: top.map((t) => ({ productId: t.productId, name: t.productName, units: t._sum.quantity ?? 0, value: Number(String(t._sum.lineTotal ?? 0)) })),
    newCustomers,
    registered,
    pendingReviews,
    weekly: weekly.map((w) => ({ week: w.week, orders: Number(w.orders) })),
  };
}
