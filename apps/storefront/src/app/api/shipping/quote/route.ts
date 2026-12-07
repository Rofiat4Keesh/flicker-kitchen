import { NextResponse } from 'next/server';
import { z } from 'zod';
import { MAX_QTY_PER_LINE } from '@/lib/cart';
import { route } from '@/lib/http';
import { shippingForCart } from '@/lib/shipping';
import { NIGERIAN_STATES } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const input = z.object({
  state: z.enum(NIGERIAN_STATES, 'Choose a state.'),
  items: z.array(z.object({ productId: z.string().trim().min(1).max(64), quantity: z.coerce.number().int().min(1).max(MAX_QTY_PER_LINE) })).min(1).max(50),
});

/** POST { state, items } → delivery fee (or "to be confirmed") and the zone's delivery estimate. */
export const POST = route(async (req: Request) => {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.', fieldErrors: z.flattenError(parsed.error).fieldErrors }, { status: 400 });
  return NextResponse.json({ data: await shippingForCart(parsed.data.items, parsed.data.state) }, { headers: { 'Cache-Control': 'no-store' } });
});
