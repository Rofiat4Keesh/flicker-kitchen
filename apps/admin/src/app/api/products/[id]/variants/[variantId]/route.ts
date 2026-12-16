import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { variantInput } from '@/lib/validation';
import { deleteVariant, updateVariant } from '@/server/variants';

type P = { id: string; variantId: string };

export const PATCH = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const input = variantInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateVariant(params.id, params.variantId, input, admin) });
});

/** Removes a variant; one that appears in orders is hidden instead. */
export const DELETE = withAdmin<P>('products:manage', async ({ params, admin }) => NextResponse.json({ data: await deleteVariant(params.id, params.variantId, admin) }));
