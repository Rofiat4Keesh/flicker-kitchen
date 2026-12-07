import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { productInput, productListQuery } from '@/lib/validation';
import { createProduct, listProducts } from '@/server/products';

export const GET = withAdmin('products:manage', async ({ req }) => {
  const q = productListQuery.parse(Object.fromEntries(req.nextUrl.searchParams));
  return NextResponse.json({ data: await listProducts(q) });
});

export const POST = withAdmin('products:manage', async ({ req }) => {
  const input = productInput.parse(await readJson(req));
  return NextResponse.json({ data: await createProduct(input) }, { status: 201 });
});
