import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { reviewCandidates } from '@/server/cj-kitchen';

export const maxDuration = 300;

const input = z.object({
  ids: z.array(z.string().trim().min(1).max(64)).min(1, 'Select at least one product.').max(50, 'Review at most 50 products at a time.'),
  action: z.enum(['approve', 'reject', 'reopen']),
  shopCategoryId: z.string().trim().max(64).nullable().optional().transform((v) => v || null),
  note: z.string().trim().max(500).nullable().optional(),
});

/** Approve (import from CJ and publish), reject, or move back to review. */
export const POST = withAdmin('products:manage', async ({ req, admin }) => {
  const { ids, action, shopCategoryId, note } = input.parse(await readJson(req));
  return NextResponse.json({ data: await reviewCandidates(ids, action, { shopCategoryId, note }, admin) });
});
