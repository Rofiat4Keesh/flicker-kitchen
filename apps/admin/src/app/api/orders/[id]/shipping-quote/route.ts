import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shippingQuoteInput } from '@/lib/validation';
import { setShippingQuote } from '@/server/shipments';

type P = { id: string };

/** Sets the delivery fee for an order awaiting a quotation (before payment only). */
export const POST = withAdmin<P>('orders:update', async ({ req, params, admin }) => {
  const input = shippingQuoteInput.parse(await readJson(req));
  return NextResponse.json({ data: await setShippingQuote(params.id, input.amount, input.note, admin) });
});
