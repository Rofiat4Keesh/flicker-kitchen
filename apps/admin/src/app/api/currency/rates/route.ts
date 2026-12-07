import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { exchangeRateInput } from '@/lib/validation';
import { rateHistory, recordRate } from '@/server/currency';

export const GET = withAdmin('pricing:manage', async () => NextResponse.json({ data: await rateHistory() }));

export const POST = withAdmin('pricing:manage', async ({ req, admin }) => {
  const input = exchangeRateInput.parse(await readJson(req));
  return NextResponse.json({ data: await recordRate(input, admin) }, { status: 201 });
});
