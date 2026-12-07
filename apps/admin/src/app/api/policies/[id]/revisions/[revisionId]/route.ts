import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { policyDraftInput } from '@/lib/validation';
import { getRevision, updateDraft } from '@/server/policies';

type P = { id: string; revisionId: string };

export const GET = withAdmin<P>('policies:manage', async ({ params }) => NextResponse.json({ data: await getRevision(params.id, params.revisionId) }));

export const PATCH = withAdmin<P>('policies:manage', async ({ req, admin, params }) => {
  const input = policyDraftInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateDraft(params.id, params.revisionId, input, admin) });
});
