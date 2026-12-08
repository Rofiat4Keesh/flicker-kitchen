import { NextResponse } from 'next/server';
import { catalogueSnapshot } from '@flicker/db/health';

export const dynamic = 'force-dynamic';

/**
 * Health check for Coolify and for the Admin Portal's shop connection check: whether the
 * Storefront reaches the database, how many Active products it sees, and a one-way fingerprint of
 * the catalogue (no names, addresses or data).
 */
export async function GET() {
  try {
    const s = await catalogueSnapshot();
    return NextResponse.json({ ok: true, ...s }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'Database unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
