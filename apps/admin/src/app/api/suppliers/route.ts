import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { supplierInput } from '@/lib/validation';
import { listSuppliers, saveSupplier } from '@/server/suppliers';

export const GET = withAdmin('shipping:manage', async () => NextResponse.json({ data: await listSuppliers() }));

export const POST = withAdmin('shipping:manage', async ({ req, admin }) => {
  const input = supplierInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveSupplier(null, input, admin) }, { status: 201 });
});
