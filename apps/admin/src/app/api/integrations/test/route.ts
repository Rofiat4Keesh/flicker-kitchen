import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { providerEnvironmentInput } from '@/lib/credential-validation';
import { testConnection } from '@/server/credentials';

/** Test connection: a real request to the provider with the saved (or server) credentials. */
export const POST = withAdmin('integrations:manage', async ({ req, admin }) => {
  const { provider, environment } = providerEnvironmentInput.parse(await readJson(req));
  return NextResponse.json({ data: await testConnection(provider, environment, admin) });
});
