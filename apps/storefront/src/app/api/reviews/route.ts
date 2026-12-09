import { NextResponse } from 'next/server';
import { requireCustomer } from '@/lib/customer-auth';
import { clientIp, jsonError, RateLimiter, readJson, requireTurnstile, route } from '@/lib/http';
import { submitReview } from '@/lib/reviews';
import { reviewInput } from '@/lib/validation';

export const dynamic = 'force-dynamic';
const limiter = new RateLimiter(10, 60 * 60 * 1000);

/** Submit a review (verified purchase only). It is published after staff approval. */
export const POST = route(async (req) => {
  const customer = await requireCustomer();
  const key = `${customer.id}:${clientIp(req)}`;
  if (limiter.blockedFor(key)) return jsonError(429, 'Too many reviews. Please try again later.');
  limiter.hit(key);
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const input = reviewInput.parse(body);
  return NextResponse.json({ data: await submitReview(customer, input) }, { status: 201 });
});
