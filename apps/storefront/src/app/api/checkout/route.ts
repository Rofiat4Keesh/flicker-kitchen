import { NextResponse } from 'next/server';
import { placeOrder } from '@/lib/checkout';
import { getCustomer } from '@/lib/customer-auth';
import { clientIp, HttpError, RateLimiter, readJson, requireTurnstile, route } from '@/lib/http';
import { checkoutInput } from '@/lib/validation';

const limiter = new RateLimiter(20, 60 * 60_000);

/** Creates an order (no payment is taken: live payments are not enabled). */
export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) throw new HttpError(429, 'Too many orders from this connection. Please contact us to complete your order.');
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const input = checkoutInput.parse(body);
  limiter.hit(ip);
  const result = await placeOrder(input, await getCustomer());
  return NextResponse.json({ data: result }, { status: result.duplicate ? 200 : 201 });
});
