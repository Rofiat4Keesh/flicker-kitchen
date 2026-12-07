import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { currencyConfig } from '@/lib/currency';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const { usdEnabled, rate } = await currencyConfig();
  return NextResponse.json({ data: { usdEnabled, rate } }, { headers: { 'Cache-Control': 'no-store' } });
});
