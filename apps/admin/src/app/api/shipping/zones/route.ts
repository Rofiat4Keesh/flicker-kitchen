import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shippingZoneInput } from '@/lib/validation';
import { createZone, listZones } from '@/server/shipping';

export const GET = withAdmin('shipping:manage', async () => NextResponse.json({ data: await listZones() }));

export const POST = withAdmin('shipping:manage', async ({ req, admin }) => {
  const input = shippingZoneInput.parse(await readJson(req));
  return NextResponse.json({ data: await createZone(input, admin) }, { status: 201 });
});
