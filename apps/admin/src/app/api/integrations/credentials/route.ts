import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { credentialCreateInput } from '@/lib/credential-validation';
import { createCredential, listCredentials } from '@/server/credentials';

/** Saved credentials: metadata and masked hint only. Plaintext values are never returned. */
export const GET = withAdmin('integrations:manage', async () => NextResponse.json({ data: await listCredentials() }));

export const POST = withAdmin('integrations:manage', async ({ req, admin }) => {
  const input = credentialCreateInput.parse(await readJson(req));
  const data = await createCredential(input, admin);
  return NextResponse.json({ data }, { status: 201 });
});
