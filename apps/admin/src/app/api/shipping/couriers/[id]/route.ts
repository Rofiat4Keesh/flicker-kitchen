import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { courierInput } from '@/lib/validation';
import { deleteCourier, saveCourier } from '@/server/shipping';

type P = { id: string };

export const PATCH = withAdmin<P>('shipping:manage', async ({ req, params, admin }) => {
  const input = courierInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveCourier(params.id, input, admin) });
});

export const DELETE = withAdmin<P>('shipping:manage', async ({ params, admin }) => NextResponse.json({ data: await deleteCourier(params.id, admin) }));
