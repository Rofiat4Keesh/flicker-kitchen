import { NextResponse } from 'next/server';
import { z } from 'zod';
import { HOME_COUNTRY, toCountryCode } from '@flicker/db/countries';
import { MAX_QTY_PER_LINE } from '@/lib/cart';
import { route } from '@/lib/http';
import { shippingForCart } from '@/lib/shipping';
import { NIGERIAN_STATES } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const STATES: readonly string[] = NIGERIAN_STATES;
const input = z.object({
  country: z.string().trim().max(60).optional().default(HOME_COUNTRY),
  state: z.string().trim().max(80).optional().default(''),
  option: z.enum(['STANDARD', 'EXPRESS']).optional().default('STANDARD'),
  items: z.array(z.object({ productId: z.string().trim().min(1).max(64), quantity: z.coerce.number().int().min(1).max(MAX_QTY_PER_LINE) })).min(1).max(50),
}).superRefine((v, ctx) => {
  const code = toCountryCode(v.country);
  if (!code) ctx.addIssue({ code: 'custom', path: ['country'], message: 'Choose a country.' });
  else if (code === HOME_COUNTRY && !STATES.includes(v.state)) ctx.addIssue({ code: 'custom', path: ['state'], message: 'Choose a state.' });
});

/**
 * POST { country?, state, option?, items } → delivery fee (or "to be confirmed" / quotation), the zone's
 * delivery estimate and whether express delivery is offered. All calculated on the server.
 */
export const POST = route(async (req: Request) => {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.', fieldErrors: z.flattenError(parsed.error).fieldErrors }, { status: 400 });
  const { items, state, option } = parsed.data;
  const data = await shippingForCart(items, { country: toCountryCode(parsed.data.country)!, state }, option);
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
});
