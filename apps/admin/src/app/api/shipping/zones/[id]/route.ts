import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shippingZoneInput } from '@/lib/validation';
import { deleteZone, getZone, updateZone } from '@/server/shipping';

type P = { id: string };

export const GET = withAdmin<P>('shipping:manage', async ({ params }) => NextResponse.json({ data: await getZone(params.id) }));

export const PATCH = withAdmin<P>('shipping:manage', async ({ req, params, admin }) => {
  const input = shippingZoneInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateZone(params.id, input, admin) });
});

export const DELETE = withAdmin<P>('shipping:manage', async ({ params, admin }) => {
  await deleteZone(params.id, admin);
  return NextResponse.json({ data: { deleted: true } });
});
