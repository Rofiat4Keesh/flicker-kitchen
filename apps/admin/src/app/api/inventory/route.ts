import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { listInventory } from '@/server/inventory';

export const GET = withAdmin('inventory:manage', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Math.min(10_000, Number(sp.get('page')) || 1));
  const data = await listInventory({ q: sp.get('q')?.slice(0, 200) || null, lowStock: sp.get('lowStock') === '1', includeArchived: sp.get('archived') === '1', page });
  return NextResponse.json({ data });
});
