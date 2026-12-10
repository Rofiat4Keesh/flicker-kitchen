import { NextResponse } from 'next/server';
import { catalogueSnapshot } from '@flicker/db/health';
import { encryptionKeyStatus } from '@flicker/db/credentials';

export const dynamic = 'force-dynamic';

/**
 * Health check for Coolify and for the Admin Portal's shop connection check: whether the
 * Storefront reaches the database, how many Active products it sees, and a one-way fingerprint of
 * the catalogue (no names, addresses or data). credentialKey is the one-way id of CREDENTIALS_ENCRYPTION_KEY
 * (a truncated hash, never the key), so the Admin can warn when the two services hold different keys.
 */
export async function GET() {
  try {
    const s = await catalogueSnapshot();
    const key = encryptionKeyStatus();
    return NextResponse.json({ ok: true, ...s, credentialKey: key.ready ? key.keyId : null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'Database unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
