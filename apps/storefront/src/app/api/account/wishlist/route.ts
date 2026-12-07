import { NextResponse } from 'next/server';
import { requireCustomer } from '@/lib/customer-auth';
import { readJson, route } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { wishlistInput } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/** Saved products of the signed-in customer (active products only). */
export const GET = route(async () => {
  const c = await requireCustomer();
  const rows = await prisma.wishlistItem.findMany({ where: { customerId: c.id, product: { status: 'ACTIVE' } }, orderBy: { createdAt: 'asc' }, select: { productId: true } });
  return NextResponse.json({ data: rows.map((r) => r.productId) });
});

/** Replaces the saved list (the browser merges its local list on sign-in). Unknown/inactive ids are ignored. */
export const PUT = route(async (req) => {
  const c = await requireCustomer();
  const { productIds } = wishlistInput.parse(await readJson(req));
  const valid = (await prisma.product.findMany({ where: { id: { in: [...new Set(productIds)] }, status: 'ACTIVE' }, select: { id: true } })).map((p) => p.id);
  await prisma.$transaction([
    prisma.wishlistItem.deleteMany({ where: { customerId: c.id, productId: { notIn: valid } } }),
    prisma.wishlistItem.createMany({ data: valid.map((productId) => ({ customerId: c.id, productId })), skipDuplicates: true }),
  ]);
  return NextResponse.json({ data: valid });
});
