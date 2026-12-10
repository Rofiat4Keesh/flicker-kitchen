import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { testCjConnection } from '@/server/cj';

export const maxDuration = 60;

/** Makes one real CJ catalogue request and reports CJ's answer (never the key). */
export const POST = withAdmin('products:manage', async () => NextResponse.json({ data: await testCjConnection() }));
