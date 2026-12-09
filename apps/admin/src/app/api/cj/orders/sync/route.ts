import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { syncCjOrders } from '@/server/cj-orders';

export const maxDuration = 120;

/** Pulls status and tracking from CJ for open supplier orders (up to 30 per call). */
export const POST = withAdmin('supplierOrders:approve', async ({ admin }) => NextResponse.json({ data: await syncCjOrders(admin) }));
