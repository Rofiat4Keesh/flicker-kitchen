import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { listCustomers } from '@/server/customers';

export const GET = withAdmin('customers:view', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Math.min(10_000, Number(sp.get('page')) || 1));
  return NextResponse.json({ data: await listCustomers({ q: sp.get('q')?.slice(0, 200) || null, page }) });
});
