import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { getCustomer } from '@/server/customers';

export const GET = withAdmin<{ id: string }>('customers:view', async ({ params }) => NextResponse.json({ data: await getCustomer(params.id) }));
