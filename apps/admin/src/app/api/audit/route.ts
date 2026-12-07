import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { listAudit } from '@/server/audit';

export const GET = withAdmin('audit:view', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  return NextResponse.json({ data: await listAudit({ entityType: sp.get('entityType'), page }) });
});
