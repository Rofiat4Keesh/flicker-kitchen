import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { shippingSettingsInput } from '@/lib/validation';
import { getShippingSettings, saveShippingSettings } from '@/server/shipping';

export const GET = withAdmin('shipping:manage', async () => NextResponse.json({ data: await getShippingSettings() }));

/** Weight bands (multipliers) and international delivery settings. */
export const PUT = withAdmin('shipping:manage', async ({ req, admin }) => {
  const input = shippingSettingsInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveShippingSettings(input, admin) });
});
