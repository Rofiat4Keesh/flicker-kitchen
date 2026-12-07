import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { refreshNow } from '@/server/currency';

/** Fetches automatic exchange rates now from the configured provider. */
export const POST = withAdmin('pricing:manage', async ({ admin }) => {
  const result = await refreshNow(admin);
  return NextResponse.json({ data: result }, { status: result.error ? 502 : 200 });
});
