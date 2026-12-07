import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { publishRevision } from '@/server/policies';

export const POST = withAdmin<{ id: string; revisionId: string }>('policies:publish', async ({ admin, params }) =>
  NextResponse.json({ data: await publishRevision(params.id, params.revisionId, admin) }),
);
