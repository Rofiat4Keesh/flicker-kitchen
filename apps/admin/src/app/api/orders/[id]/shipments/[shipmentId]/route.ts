import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shipmentUpdateInput } from '@/lib/validation';
import { updateShipment } from '@/server/shipments';

type P = { id: string; shipmentId: string };

export const PATCH = withAdmin<P>('orders:update', async ({ req, params, admin }) => {
  const input = shipmentUpdateInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateShipment(params.id, params.shipmentId, input, admin) });
});
