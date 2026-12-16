import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { getCjSettings, saveCjSettings } from '@/server/cj';

const input = z.object({
  markupPercent: z.coerce.number().min(0, 'Use 0 or more.').max(500, 'Use 500 or less.').multipleOf(0.01, 'Use at most two decimals.').optional(),
  fromCountryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Use a two-letter country code, e.g. CN or US.').optional(),
  logisticName: z.string().trim().max(80).nullable().optional(),
  // Automatic supplier ordering was removed: every CJ order needs an admin's approval.
  autoOrder: z.literal(false, { message: 'Automatic supplier ordering is not available: every CJ order needs an admin to approve it after payment.' }).optional(),
});

export const GET = withAdmin('products:manage', async () => NextResponse.json({ data: await getCjSettings() }));

export const PUT = withAdmin('pricing:manage', async ({ req, admin }) => {
  const { autoOrder: _ignored, ...parsed } = input.parse(await readJson(req));
  return NextResponse.json({ data: await saveCjSettings(parsed, admin) });
});
