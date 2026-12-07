import { NextResponse } from 'next/server';
import { z } from 'zod';
import { quoteCart, quoteInput } from '@/lib/cart';

export const dynamic = 'force-dynamic';

/** POST { items: [{ productId, quantity }] } → current server-side prices and availability. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const parsed = quoteInput.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid cart.', fieldErrors: z.flattenError(parsed.error).fieldErrors }, { status: 400 });
  try {
    return NextResponse.json({ data: await quoteCart(parsed.data.items) });
  } catch (err) {
    console.error('[storefront] cart quote failed', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'The shop is temporarily unavailable. Please try again shortly.' }, { status: 503 });
  }
}
