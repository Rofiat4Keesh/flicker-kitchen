import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { courierInput } from '@/lib/validation';
import { listCouriers, saveCourier } from '@/server/shipping';

export const GET = withAdmin('shipping:manage', async () => NextResponse.json({ data: await listCouriers() }));

export const POST = withAdmin('shipping:manage', async ({ req, admin }) => {
  const input = courierInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveCourier(null, input, admin) }, { status: 201 });
});
