import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { dispatchLocationInput } from '@/lib/validation';
import { listDispatchLocations, saveDispatchLocation } from '@/server/suppliers';

export const GET = withAdmin('shipping:manage', async () => NextResponse.json({ data: await listDispatchLocations() }));

export const POST = withAdmin('shipping:manage', async ({ req, admin }) => {
  const input = dispatchLocationInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveDispatchLocation(null, input, admin) }, { status: 201 });
});
