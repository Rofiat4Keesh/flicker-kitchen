import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { approveCjOrder, getCjOrderPanel, rejectCjOrder, retryCjOrder, syncCjOrders } from '@/server/cj-orders';

export const maxDuration = 120;

const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('reject'), reason: z.string().trim().min(3, 'Give a reason (at least 3 characters).').max(500) }),
  z.object({ action: z.literal('retry') }),
  z.object({ action: z.literal('sync') }),
]);

export const GET = withAdmin<{ id: string }>('orders:view', async ({ params }) => NextResponse.json({ data: await getCjOrderPanel(params.id) }));

/**
 * The ONLY way an order reaches CJdropshipping: an admin with supplierOrders:approve approves it.
 * approve → creates the CJ order (sandbox unless CJ_ORDER_MODE=live); reject → never sent;
 * retry → re-sends after a failure (duplicate-safe); sync → pulls CJ status and tracking.
 */
export const POST = withAdmin<{ id: string }>('supplierOrders:approve', async ({ req, params, admin }) => {
  const body = input.parse(await readJson(req));
  switch (body.action) {
    case 'approve': return NextResponse.json({ data: await approveCjOrder(params.id, admin) });
    case 'reject': return NextResponse.json({ data: await rejectCjOrder(params.id, body.reason, admin) });
    case 'retry': return NextResponse.json({ data: await retryCjOrder(params.id, admin) });
    case 'sync': return NextResponse.json({ data: await syncCjOrders(admin, params.id) });
  }
});
