import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { productInput } from '@/lib/validation';
import { deleteProduct, getProduct, updateProduct } from '@/server/products';

type P = { id: string };

export const GET = withAdmin<P>('products:manage', async ({ params }) => NextResponse.json({ data: await getProduct(params.id) }));

export const PATCH = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const input = productInput.parse(await readJson(req));
  const product = await updateProduct(params.id, input);
  await recordAudit(prisma, admin, { action: 'product.update', entityType: 'Product', entityId: params.id, summary: `Updated product "${input.name}" (${input.status}).` });
  return NextResponse.json({ data: product });
});

export const DELETE = withAdmin<P>('products:manage', async ({ params, admin }) => {
  const before = await prisma.product.findUnique({ where: { id: params.id }, select: { name: true, sku: true } });
  await deleteProduct(params.id);
  await recordAudit(prisma, admin, { action: 'product.delete', entityType: 'Product', entityId: params.id, summary: `Deleted product "${before?.name ?? params.id}"${before?.sku ? ` (SKU ${before.sku})` : ''}.` });
  return NextResponse.json({ data: { deleted: true } });
});
