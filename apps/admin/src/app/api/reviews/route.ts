import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { listReviews } from '@/server/reviews';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const GET = withAdmin('reviews:moderate', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const s = sp.get('status');
  const status = STATUSES.find((x) => x === s) ?? null;
  return NextResponse.json({ data: await listReviews({ status, page: Math.max(1, Number(sp.get('page')) || 1) }) });
});
