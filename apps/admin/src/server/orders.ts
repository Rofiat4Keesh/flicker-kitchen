import { prisma, type OrderStatus, type PaymentStatus, type Prisma } from '@flicker/db';
import { notFound, ServiceError } from './errors';
import { checkTransition } from './order-rules';

export const ORDERS_PAGE_SIZE = 25;

export async function listOrders(q: { q?: string | null; status?: OrderStatus | null; paymentStatus?: PaymentStatus | null; from?: string | null; to?: string | null; page: number }) {
  const createdAt: Prisma.DateTimeFilter = {};
  if (q.from) createdAt.gte = new Date(`${q.from}T00:00:00+01:00`);
  if (q.to) createdAt.lte = new Date(`${q.to}T23:59:59.999+01:00`);
  const where: Prisma.OrderWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.paymentStatus ? { paymentStatus: q.paymentStatus } : {}),
    ...(q.from || q.to ? { createdAt } : {}),
    ...(q.q
      ? {
          OR: [
            { orderNumber: { contains: q.q, mode: 'insensitive' } },
            { customer: { email: { contains: q.q, mode: 'insensitive' } } },
            { customer: { firstName: { contains: q.q, mode: 'insensitive' } } },
            { customer: { lastName: { contains: q.q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: { customer: { select: { id: true, email: true, firstName: true, lastName: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * ORDERS_PAGE_SIZE,
      take: ORDERS_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)) };
}

export async function getOrder(id: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { customer: true, items: { include: { product: { select: { id: true, slug: true, sku: true } } } } },
  });
  if (!order) throw notFound('Order');
  return order;
}

/** Moves an order to a new fulfilment status. Uses a conditional update so concurrent edits cannot skip steps. */
export async function updateOrderStatus(id: string, to: OrderStatus) {
  const order = await prisma.order.findUnique({ where: { id }, select: { id: true, status: true, paymentStatus: true } });
  if (!order) throw notFound('Order');
  const problem = checkTransition(order.status, to, order.paymentStatus);
  if (problem) throw new ServiceError(409, problem);
  const result = await prisma.order.updateMany({ where: { id, status: order.status, paymentStatus: order.paymentStatus }, data: { status: to } });
  if (result.count === 0) throw new ServiceError(409, 'This order was changed by someone else. Reload and try again.');
  return prisma.order.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, paymentStatus: true } });
}
