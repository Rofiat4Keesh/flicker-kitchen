import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { currencySettingInput } from '@/lib/validation';
import { getCurrencySetting, setUsdDisplay } from '@/server/currency';

export const GET = withAdmin('pricing:manage', async () => NextResponse.json({ data: await getCurrencySetting() }));

export const PUT = withAdmin('pricing:manage', async ({ req, admin }) => {
  const { usdDisplayEnabled } = currencySettingInput.parse(await readJson(req));
  return NextResponse.json({ data: await setUsdDisplay(usdDisplayEnabled, admin) });
});
