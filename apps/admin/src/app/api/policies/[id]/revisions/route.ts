import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { newDraftInput } from '@/lib/validation';
import { createDraft } from '@/server/policies';

/** Starts a new draft version (copied from `fromRevisionId` or the latest version). */
export const POST = withAdmin<{ id: string }>('policies:manage', async ({ req, admin, params }) => {
  const input = newDraftInput.parse(await readJson(req));
  return NextResponse.json({ data: await createDraft(params.id, admin, input.fromRevisionId) }, { status: 201 });
});
