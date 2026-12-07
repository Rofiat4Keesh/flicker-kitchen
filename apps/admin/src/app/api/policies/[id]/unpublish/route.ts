import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { unpublishPolicy } from '@/server/policies';

export const POST = withAdmin<{ id: string }>('policies:publish', async ({ admin, params }) => NextResponse.json({ data: await unpublishPolicy(params.id, admin) }));
