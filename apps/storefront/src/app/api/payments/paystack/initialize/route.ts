import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCustomer } from '@/lib/customer-auth';
import { clientIp, HttpError, RateLimiter, readJson, route } from '@/lib/http';
import { findOrderForViewer, trackOrder } from '@/lib/orders';
import { startPayment } from '@/lib/payments';

const limiter = new RateLimiter(20, 15 * 60_000);
const input = z.object({ orderNumber: z.string().trim().toUpperCase().max(40), token: z.string().trim().max(200).optional(), email: z.string().trim().max(254).optional() });

/** Starts a Paystack (test mode) payment for an order the caller owns or holds the guest link for. */
export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) throw new HttpError(429, 'Too many attempts. Please try again in a few minutes.');
  limiter.hit(ip);
  const { orderNumber, token, email } = input.parse(await readJson(req));
  // Same access as the order page (owner or guest link) or the tracking page (order number + email).
  const order = (await findOrderForViewer(orderNumber, await getCustomer(), token)) ?? (email ? await trackOrder(orderNumber, email) : null);
  if (!order) throw new HttpError(404, 'Order not found.');
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || new URL(req.url).protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');
  const base = (process.env.PAYMENT_CALLBACK_BASE_URL || `${proto}://${host}`).replace(/\/+$/, '');
  return NextResponse.json({ data: await startPayment(orderNumber, base) });
});
