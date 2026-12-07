import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { getOrder } from '@/server/orders';

export const GET = withAdmin<{ id: string }>('orders:view', async ({ params }) => NextResponse.json({ data: await getOrder(params.id) }));
