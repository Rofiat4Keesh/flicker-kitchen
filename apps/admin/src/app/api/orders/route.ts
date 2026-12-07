import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { orderListQuery } from '@/lib/validation';
import { listOrders } from '@/server/orders';

export const GET = withAdmin('orders:view', async ({ req }) => {
  const q = orderListQuery.parse(Object.fromEntries(req.nextUrl.searchParams));
  return NextResponse.json({ data: await listOrders(q) });
});
