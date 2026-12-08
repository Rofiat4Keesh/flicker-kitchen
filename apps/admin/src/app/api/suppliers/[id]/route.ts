import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { supplierInput } from '@/lib/validation';
import { deleteSupplier, saveSupplier } from '@/server/suppliers';

type P = { id: string };

export const PATCH = withAdmin<P>('shipping:manage', async ({ req, params, admin }) => {
  const input = supplierInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveSupplier(params.id, input, admin) });
});

export const DELETE = withAdmin<P>('shipping:manage', async ({ params, admin }) => NextResponse.json({ data: await deleteSupplier(params.id, admin) }));
