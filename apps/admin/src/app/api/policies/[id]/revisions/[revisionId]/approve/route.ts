import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { approveRevision } from '@/server/policies';

export const POST = withAdmin<{ id: string; revisionId: string }>('policies:publish', async ({ admin, params }) =>
  NextResponse.json({ data: await approveRevision(params.id, params.revisionId, admin) }),
);
