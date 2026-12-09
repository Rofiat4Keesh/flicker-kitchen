import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { getCjSettings, saveCjSettings } from '@/server/cj';

const input = z.object({ markupPercent: z.coerce.number().min(0, 'Use 0 or more.').max(500, 'Use 500 or less.').multipleOf(0.01, 'Use at most two decimals.') });

export const GET = withAdmin('products:manage', async () => NextResponse.json({ data: await getCjSettings() }));

export const PUT = withAdmin('pricing:manage', async ({ req, admin }) => {
  const { markupPercent } = input.parse(await readJson(req));
  return NextResponse.json({ data: await saveCjSettings({ markupPercent }, admin) });
});
