import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { dispatchLocationInput } from '@/lib/validation';
import { deleteDispatchLocation, saveDispatchLocation } from '@/server/suppliers';

type P = { id: string };

export const PATCH = withAdmin<P>('shipping:manage', async ({ req, params, admin }) => {
  const input = dispatchLocationInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveDispatchLocation(params.id, input, admin) });
});

export const DELETE = withAdmin<P>('shipping:manage', async ({ params, admin }) => NextResponse.json({ data: await deleteDispatchLocation(params.id, admin) }));
