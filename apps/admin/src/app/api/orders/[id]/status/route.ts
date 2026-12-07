import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { orderStatusInput } from '@/lib/validation';
import { updateOrderStatus } from '@/server/orders';

/** Fulfilment status update: { status, carrier?, trackingNumber?, note? }. Payment statuses cannot be changed here. */
export const POST = withAdmin<{ id: string }>('orders:update', async ({ req, params, admin }) => {
  const { status, carrier, trackingNumber, note } = orderStatusInput.parse(await readJson(req));
  const order = await updateOrderStatus(params.id, status, admin, { carrier, trackingNumber, note });
  await recordAudit(prisma, admin, { action: 'order.status', entityType: 'Order', entityId: params.id, summary: `Changed order ${order.orderNumber} to ${status}.` });
  return NextResponse.json({ data: order });
});
