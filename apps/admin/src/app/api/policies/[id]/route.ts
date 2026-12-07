import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { getPolicy } from '@/server/policies';

export const GET = withAdmin<{ id: string }>('policies:manage', async ({ params }) => NextResponse.json({ data: await getPolicy(params.id) }));
