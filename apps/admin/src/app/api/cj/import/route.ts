import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { importCjVariant } from '@/server/cj';

const input = z.object({
  pid: z.string().trim().min(1).max(64),
  vid: z.string().trim().min(1).max(64),
  categoryId: z.string().trim().max(64).nullable().optional().transform((v) => v || null),
});

/** Imports one CJ variant as a Draft product (price = CJ cost + markup, converted to naira). */
export const POST = withAdmin('products:manage', async ({ req, admin }) => {
  const data = await importCjVariant(input.parse(await readJson(req)), admin);
  return NextResponse.json({ data }, { status: 201 });
});
