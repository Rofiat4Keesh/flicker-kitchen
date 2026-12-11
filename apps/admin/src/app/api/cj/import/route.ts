import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { getCjProduct, importCjVariant } from '@/server/cj';
import { assertKitchenProduct, markCandidateImported } from '@/server/cj-kitchen';

const input = z.object({
  pid: z.string().trim().min(1).max(64),
  vid: z.string().trim().min(1).max(64),
  categoryId: z.string().trim().max(64).nullable().optional().transform((v) => v || null),
});

/**
 * Imports one CJ variant and publishes it (price = CJ cost + markup, converted to naira). Staff importing
 * by hand is their approval; only products in the chosen kitchen-utensil categories are accepted.
 */
export const POST = withAdmin('products:manage', async ({ req, admin }) => {
  const body = input.parse(await readJson(req));
  const product = await getCjProduct({ pid: body.pid });
  await assertKitchenProduct(product);
  const data = await importCjVariant({ ...body, product }, admin);
  await markCandidateImported(body.pid, data.id, admin);
  return NextResponse.json({ data }, { status: 201 });
});
