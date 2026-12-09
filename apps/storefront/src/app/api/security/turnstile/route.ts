import { NextResponse } from 'next/server';
import { turnstileSiteKey } from '@flicker/db/turnstile';

export const dynamic = 'force-dynamic';

/** Public Turnstile site key for the forms (null when the security check is not configured). Never the secret. */
export function GET() {
  return NextResponse.json({ data: { siteKey: turnstileSiteKey() } }, { headers: { 'Cache-Control': 'no-store' } });
}
