import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { parseRange, salesCsv } from '@/server/reports';

export const dynamic = 'force-dynamic';

/** CSV of orders in a date range (Lagos days). No customer names, emails, phones or street addresses. */
export const GET = withAdmin('reports:view', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const range = parseRange({ from: sp.get('from'), to: sp.get('to') });
  const csv = await salesCsv(range);
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="flicker-orders-${range.from}-to-${range.to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
