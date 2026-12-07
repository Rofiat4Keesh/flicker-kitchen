import { prisma, type Prisma } from '@flicker/db';
import { notFound } from './errors';

export const CUSTOMERS_PAGE_SIZE = 25;

export async function listCustomers(q: { q?: string | null; page: number }) {
  const where: Prisma.CustomerWhereInput = q.q
    ? {
        OR: [
          { email: { contains: q.q, mode: 'insensitive' } },
          { firstName: { contains: q.q, mode: 'insensitive' } },
          { lastName: { contains: q.q, mode: 'insensitive' } },
          { phone: { contains: q.q } },
        ],
      }
    : {};
  const [total, items] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      include: { _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * CUSTOMERS_PAGE_SIZE,
      take: CUSTOMERS_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE)) };
}

export async function getCustomer(id: string) {
  const customer = await prisma.customer.findUnique({ where: { id }, include: { orders: { orderBy: { createdAt: 'desc' }, take: 100 } } });
  if (!customer) throw notFound('Customer');
  return customer;
}
