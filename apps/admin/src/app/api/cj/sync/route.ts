import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { syncCjProducts } from '@/server/cj';

export const maxDuration = 120;

/** Refreshes price and stock of imported CJ products (one batch per call). */
export const POST = withAdmin('products:manage', async ({ admin }) => NextResponse.json({ data: await syncCjProducts(admin) }));
