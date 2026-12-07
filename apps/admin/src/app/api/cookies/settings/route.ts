import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { cookieSettingsInput } from '@/lib/validation';
import { cookieSettingsHistory, currentCookieSettings, saveCookieSettings } from '@/server/cookies';

export const GET = withAdmin('policies:manage', async () =>
  NextResponse.json({ data: { current: await currentCookieSettings(), history: await cookieSettingsHistory() } }),
);

export const PUT = withAdmin('policies:publish', async ({ req, admin }) => {
  const input = cookieSettingsInput.parse(await readJson(req));
  return NextResponse.json({ data: await saveCookieSettings(input, admin) });
});
