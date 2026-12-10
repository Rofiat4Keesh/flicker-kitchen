import { NextResponse } from 'next/server';
import { checkTurnstileSecret, turnstileConfigStatus } from '@flicker/db/turnstile';
import { withAdmin } from '@/lib/api';

export const maxDuration = 30;

/**
 * Turnstile configuration check for this Admin service: which variables are set (true/false), look-alike
 * variable NAMES, and whether Cloudflare accepts the secret key. Never returns a key.
 */
export const POST = withAdmin('settings:view', async () => {
  const status = turnstileConfigStatus();
  return NextResponse.json({ data: { ...status, cloudflare: await checkTurnstileSecret() } });
});
