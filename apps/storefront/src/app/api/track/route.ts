import { NextResponse } from 'next/server';
import { clientIp, HttpError, RateLimiter, readJson, route } from '@/lib/http';
import { toOrderView, trackOrder } from '@/lib/orders';
import { trackInput } from '@/lib/validation';

const limiter = new RateLimiter(20, 15 * 60_000);

/** Order tracking by order number and email. */
export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) throw new HttpError(429, 'Too many attempts. Please try again in a few minutes.');
  const { orderNumber, email } = trackInput.parse(await readJson(req));
  const order = await trackOrder(orderNumber, email);
  if (!order) {
    limiter.hit(ip);
    throw new HttpError(404, 'We could not find an order with that number and email address.');
  }
  return NextResponse.json({ data: toOrderView(order) });
});
