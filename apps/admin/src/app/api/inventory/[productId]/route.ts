import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { stockAdjustInput } from '@/lib/validation';
import { adjustStock } from '@/server/inventory';

type P = { productId: string };

/** Adjust stock: { mode: 'increment' | 'decrement' | 'set', quantity } */
export const POST = withAdmin<P>('inventory:manage', async ({ req, params }) => {
  const { mode, quantity } = stockAdjustInput.parse(await readJson(req));
  return NextResponse.json({ data: await adjustStock(params.productId, mode, quantity) });
});
