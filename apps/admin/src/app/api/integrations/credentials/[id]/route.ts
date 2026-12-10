import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { credentialReplaceInput, credentialUpdateInput } from '@/lib/credential-validation';
import { deleteCredential, replaceCredential, updateCredential } from '@/server/credentials';

type P = { id: string };

/** Edit details (description, on/off, name and category of other services). Never the value. */
export const PATCH = withAdmin<P>('integrations:manage', async ({ req, params, admin }) => {
  const input = credentialUpdateInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateCredential(params.id, input, admin) });
});

/** Replace / rotate the value. */
export const PUT = withAdmin<P>('integrations:manage', async ({ req, params, admin }) => {
  const { value } = credentialReplaceInput.parse(await readJson(req));
  return NextResponse.json({ data: await replaceCredential(params.id, value, admin) });
});

export const DELETE = withAdmin<P>('integrations:manage', async ({ params, admin }) => {
  await deleteCredential(params.id, admin);
  return NextResponse.json({ data: { deleted: true } });
});
