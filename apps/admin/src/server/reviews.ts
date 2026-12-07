import { prisma, type Prisma, type ReviewStatus } from '@flicker/db';
import { recordAudit, type AuditActor } from './audit';
import { notFound } from './errors';

export const REVIEW_PAGE_SIZE = 30;

export async function listReviews(q: { status?: ReviewStatus | null; page: number }) {
  const where: Prisma.ReviewWhereInput = q.status ? { status: q.status } : {};
  const [total, items, pending] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * REVIEW_PAGE_SIZE, take: REVIEW_PAGE_SIZE,
      include: { product: { select: { id: true, name: true, slug: true } }, customer: { select: { id: true, email: true } } },
    }),
    prisma.review.count({ where: { status: 'PENDING' } }),
  ]);
  return { total, items, pending, page: q.page, pageCount: Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE)) };
}

/** Approve (publish) or reject a review. Can be changed later; every decision is audited. */
export async function moderateReview(id: string, status: 'APPROVED' | 'REJECTED', note: string | null | undefined, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id }, include: { product: { select: { name: true } } } });
    if (!r) throw notFound('Review');
    const updated = await tx.review.update({ where: { id }, data: { status, moderationNote: note ?? null, moderatedByName: actor.name, moderatedAt: new Date() }, select: { id: true, status: true } });
    await recordAudit(tx, actor, { action: `review.${status.toLowerCase()}`, entityType: 'Review', entityId: id, summary: `${status === 'APPROVED' ? 'Published' : 'Rejected'} a ${r.rating}-star review of "${r.product.name}".` });
    return updated;
  });
}
