import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { currencyConfig } from '@/lib/currency';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const { currencies, rates, usdEnabled, rate } = await currencyConfig();
  // Only rates for currencies the shop offers are sent to the browser.
  const offered = Object.fromEntries(currencies.map((c) => [c, rates[c]]));
  return NextResponse.json({ data: { currencies, rates: offered, usdEnabled, rate: usdEnabled ? rate : null } }, { headers: { 'Cache-Control': 'no-store' } });
});
