import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { productInput, productListQuery } from '@/lib/validation';
import { createProduct, listProducts } from '@/server/products';

export const GET = withAdmin('products:manage', async ({ req }) => {
  const q = productListQuery.parse(Object.fromEntries(req.nextUrl.searchParams));
  return NextResponse.json({ data: await listProducts(q) });
});

export const POST = withAdmin('products:manage', async ({ req, admin }) => {
  const input = productInput.parse(await readJson(req));
  const product = await createProduct(input);
  await recordAudit(prisma, admin, { action: 'product.create', entityType: 'Product', entityId: product.id, summary: `Created product "${input.name}" (${input.status}).` });
  return NextResponse.json({ data: product }, { status: 201 });
});
