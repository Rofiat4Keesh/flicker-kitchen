/**
 * Product reviews. Only signed-in customers with a DELIVERED order containing the product may review
 * it (verified purchase); one review per product per customer; shown only after staff approval.
 * Customers are shown by first name and last initial only.
 */
import type { z } from 'zod';
import { HttpError } from './http';
import { prisma } from './prisma';
import type { SessionCustomer } from './customer-auth';
import type { reviewInput } from './validation';

export type PublicReview = { id: string; rating: number; title: string | null; body: string; displayName: string; createdAt: string };

export async function productReviews(productId: string) {
  const [reviews, agg] = await Promise.all([
    prisma.review.findMany({ where: { productId, status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, rating: true, title: true, body: true, displayName: true, createdAt: true } }),
    prisma.review.aggregate({ where: { productId, status: 'APPROVED' }, _avg: { rating: true }, _count: { _all: true } }),
  ]);
  return {
    reviews: reviews.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) as PublicReview[],
    count: agg._count._all,
    average: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null,
  };
}

async function deliveredOrderWith(customerId: string, productId: string) {
  return prisma.order.findFirst({ where: { customerId, status: 'DELIVERED', items: { some: { productId } } }, select: { id: true }, orderBy: { createdAt: 'desc' } });
}

export async function reviewEligibility(customer: SessionCustomer | null, productId: string) {
  if (!customer) return { eligible: false, reason: 'signin' as const };
  const existing = await prisma.review.findUnique({ where: { productId_customerId: { productId, customerId: customer.id } }, select: { status: true } });
  if (existing) return { eligible: false, reason: 'already' as const, status: existing.status };
  if (!(await deliveredOrderWith(customer.id, productId))) return { eligible: false, reason: 'not_purchased' as const };
  return { eligible: true as const, reason: null };
}

export function displayNameFor(c: Pick<SessionCustomer, 'firstName' | 'lastName'>) {
  const first = c.firstName?.trim() || 'Customer';
  const initial = c.lastName?.trim()?.[0];
  return initial ? `${first} ${initial.toUpperCase()}.` : first;
}

export async function submitReview(customer: SessionCustomer, input: z.infer<typeof reviewInput>) {
  const product = await prisma.product.findFirst({ where: { id: input.productId, status: 'ACTIVE' }, select: { id: true } });
  if (!product) throw new HttpError(404, 'Product not found.');
  const order = await deliveredOrderWith(customer.id, product.id);
  if (!order) throw new HttpError(403, 'Only customers who have received this product can review it.');
  try {
    return await prisma.review.create({
      data: { productId: product.id, customerId: customer.id, orderId: order.id, rating: input.rating, title: input.title ?? null, body: input.body, displayName: displayNameFor(customer) },
      select: { id: true, status: true },
    });
  } catch (err) {
    if (err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P2002') throw new HttpError(409, 'You have already reviewed this product.');
    throw err;
  }
}
