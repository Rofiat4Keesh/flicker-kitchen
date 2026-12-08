import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shipmentCreateInput } from '@/lib/validation';
import { createShipment, listOrderShipments } from '@/server/shipments';

type P = { id: string };

export const GET = withAdmin<P>('orders:view', async ({ params }) => NextResponse.json({ data: await listOrderShipments(params.id) }));

export const POST = withAdmin<P>('orders:update', async ({ req, params, admin }) => {
  const input = shipmentCreateInput.parse(await readJson(req));
  return NextResponse.json({ data: await createShipment(params.id, input, admin) }, { status: 201 });
});
