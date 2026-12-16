import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { variantInput } from '@/lib/validation';
import { createVariant, listVariants } from '@/server/variants';

type P = { id: string };

export const GET = withAdmin<P>('products:manage', async ({ params }) => NextResponse.json({ data: await listVariants(params.id) }));

/** Adds a variant (option values, SKU, supplier mapping, price, stock, weight, photo). */
export const POST = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const input = variantInput.parse(await readJson(req));
  return NextResponse.json({ data: await createVariant(params.id, input, admin) }, { status: 201 });
});
