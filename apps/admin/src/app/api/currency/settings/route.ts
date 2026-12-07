import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { currencySettingInput } from '@/lib/validation';
import { getCurrencySetting, saveCurrencySetting } from '@/server/currency';

export const GET = withAdmin('pricing:manage', async () => NextResponse.json({ data: await getCurrencySetting() }));

export const PUT = withAdmin('pricing:manage', async ({ req, admin }) => {
  const input = currencySettingInput.parse(await readJson(req));
  // Older clients send { usdDisplayEnabled } only.
  if (input.usdDisplayEnabled !== undefined && !input.enabled) {
    const current = await getCurrencySetting();
    const others = current.enabled.filter((c) => c !== 'USD');
    input.enabled = input.usdDisplayEnabled ? ['USD', ...others] : others;
  }
  const saved = await saveCurrencySetting(input, admin);
  return NextResponse.json({ data: { ...saved, usdDisplayEnabled: saved.enabled.includes('USD') } });
});
