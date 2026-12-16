import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { stockAdjustInput } from '@/lib/validation';
import { adjustStock, stockHistory } from '@/server/inventory';

type P = { productId: string };

/** Stock movement history for a product. */
export const GET = withAdmin<P>('inventory:manage', async ({ params }) => NextResponse.json({ data: await stockHistory(params.productId) }));

/** Adjust stock: { mode: 'increment' | 'decrement' | 'set', quantity, note? } — recorded as a stock movement. */
export const POST = withAdmin<P>('inventory:manage', async ({ req, params, admin }) => {
  const { mode, quantity, note, variantId } = stockAdjustInput.parse(await readJson(req));
  return NextResponse.json({ data: await adjustStock(params.productId, mode, quantity, admin, note, variantId) });
});
