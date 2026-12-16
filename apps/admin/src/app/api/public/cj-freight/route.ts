import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { RateLimiter } from '@/lib/auth/rate-limit';
import { cjFreightForCart } from '@/server/cj';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Delivery fee for CJ items in a cart, used by the Storefront (server to server, and its delivery-fee
 * preview). No sign-in: it reveals only the CJ freight cost for the customer's own cart. Quotes are
 * cached for 6 hours and requests are rate limited, so CJ's one-request-per-second limit is respected.
 */
const schema = z.object({
  country: z.string().regex(/^[A-Za-z]{2}$/),
  items: z.array(z.object({ productId: z.string().min(1).max(64), variantId: z.string().min(1).max(64).nullable().optional(), quantity: z.number().int().min(1).max(999) })).min(1).max(50),
});
const limiter = new RateLimiter(60, 60_000);

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (limiter.blockedFor(ip)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  limiter.hit(ip);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const r = await cjFreightForCart(parsed.data.items, parsed.data.country);
  // The CJ method name and US$ cost stay internal; customers see the naira fee and CJ's delivery days.
  const data = r.status === 'QUOTED' ? { status: r.status, productIds: r.productIds, feeNgn: r.feeNgn, days: r.days } : r.status === 'UNAVAILABLE' ? { status: r.status, productIds: r.productIds } : { status: r.status };
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
}
