import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { reviewModerationInput } from '@/lib/validation';
import { moderateReview } from '@/server/reviews';

export const POST = withAdmin<{ id: string }>('reviews:moderate', async ({ req, admin, params }) => {
  const { status, note } = reviewModerationInput.parse(await readJson(req));
  return NextResponse.json({ data: await moderateReview(params.id, status, note, admin) });
});
