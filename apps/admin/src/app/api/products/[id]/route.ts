import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { productInput } from '@/lib/validation';
import { deleteProduct, getProduct, updateProduct } from '@/server/products';

type P = { id: string };

export const GET = withAdmin<P>('products:manage', async ({ params }) => NextResponse.json({ data: await getProduct(params.id) }));

export const PATCH = withAdmin<P>('products:manage', async ({ req, params }) => {
  const input = productInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateProduct(params.id, input) });
});

export const DELETE = withAdmin<P>('products:manage', async ({ params }) => {
  await deleteProduct(params.id);
  return NextResponse.json({ data: { deleted: true } });
});
