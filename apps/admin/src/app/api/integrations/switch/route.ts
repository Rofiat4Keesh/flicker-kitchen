import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { providerSwitchInput } from '@/lib/credential-validation';
import { setProviderSwitch } from '@/server/credentials';

/** Switch an integration (Turnstile, CJdropshipping) on or off without deleting its credentials. */
export const PUT = withAdmin('integrations:manage', async ({ req, admin }) => {
  const { provider, enabled } = providerSwitchInput.parse(await readJson(req));
  return NextResponse.json({ data: await setProviderSwitch(provider, enabled, admin) });
});
