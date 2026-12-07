import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { consentStats, recentConsents } from '@/server/cookies';

export const GET = withAdmin('policies:manage', async () =>
  NextResponse.json({ data: { stats: await consentStats(30), recent: await recentConsents(25) } }),
);
