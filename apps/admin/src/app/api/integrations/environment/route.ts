import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { providerEnvironmentInput } from '@/lib/credential-validation';
import { setProviderEnvironment } from '@/server/credentials';

/** Choose whether an integration uses its Test or Production credentials (MPGS stays Test). */
export const PUT = withAdmin('integrations:manage', async ({ req, admin }) => {
  const { provider, environment } = providerEnvironmentInput.parse(await readJson(req));
  return NextResponse.json({ data: await setProviderEnvironment(provider, environment, admin) });
});
