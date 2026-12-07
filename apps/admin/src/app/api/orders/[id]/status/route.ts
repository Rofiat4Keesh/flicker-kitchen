import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { orderStatusInput } from '@/lib/validation';
import { updateOrderStatus } from '@/server/orders';

/** Fulfilment status update: { status }. Payment statuses cannot be changed here. */
export const POST = withAdmin<{ id: string }>('orders:update', async ({ req, params }) => {
  const { status } = orderStatusInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateOrderStatus(params.id, status) });
});
