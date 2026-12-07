import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@flicker/db';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { setProductStatus } from '@/server/products';

type P = { id: string };
const input = z.object({ status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']) });
const LABEL = { ACTIVE: 'published to the shop', DRAFT: 'hidden from the shop (Draft)', ARCHIVED: 'archived' } as const;

/** One-click publish / unpublish from the product list. */
export const PUT = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const { status } = input.parse(await readJson(req));
  const { product, previous } = await setProductStatus(params.id, status);
  if (previous !== status) await recordAudit(prisma, admin, { action: 'product.status', entityType: 'Product', entityId: product.id, summary: `"${product.name}" ${LABEL[status]} (was ${previous}).` });
  return NextResponse.json({ data: product });
});
