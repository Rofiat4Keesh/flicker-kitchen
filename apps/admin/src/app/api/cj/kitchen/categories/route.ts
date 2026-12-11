import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { saveKitchenSelection } from '@/server/cj-kitchen';

const input = z.object({ categoryIds: z.array(z.string().trim().min(1).max(200)).min(1, 'Choose at least one category.').max(200) });

/** Save which CJ third-level categories count as kitchen utensils. */
export const PUT = withAdmin('products:manage', async ({ req, admin }) => {
  const { categoryIds } = input.parse(await readJson(req));
  return NextResponse.json({ data: await saveKitchenSelection(categoryIds, admin) });
});
