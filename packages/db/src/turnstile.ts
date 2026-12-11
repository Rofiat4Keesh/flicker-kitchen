/**
 * Cloudflare Turnstile (CAPTCHA) server-side verification, shared by the Storefront and Admin Portal.
 *
 * - Enabled only when both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set (otherwise forms work
 *   without a challenge, as before) and it has not been switched off in the Admin (TURNSTILE_ENABLED=false). The secret never leaves the server.
 * - Every protected form sends the widget's one-time token; the server checks it with Cloudflare's
 *   Siteverify API before doing anything else. Network errors fail closed (the request is refused).
 * - TURNSTILE_VERIFY_URL may point to a local mock for automated tests (localhost only).
 */
import { runtimeEnv } from './credential-runtime';

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TOKEN_HEADER = 'x-turnstile-token';

/** Reads a variable as Coolify passes it; surrounding whitespace or quotes (a copy-paste slip) are ignored. */
function envValue(name: string): string | null {
  const v = runtimeEnv()[name]?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return v ? v : null;
}

/** Staff can switch Turnstile off in Admin → API & Integrations (or with TURNSTILE_ENABLED=false). */
export function turnstileSwitchedOff(): boolean {
  return envValue('TURNSTILE_ENABLED')?.toLowerCase() === 'false';
}

export function turnstileSiteKey(): string | null {
  if (turnstileSwitchedOff()) return null;
  const site = envValue('TURNSTILE_SITE_KEY');
  return site && envValue('TURNSTILE_SECRET_KEY') ? site : null;
}

/**
 * Which Turnstile variables this service can see (true/false only, never values), plus the NAMES of other
 * variables that look like Turnstile keys, so staff can spot a key saved under the wrong name.
 */
export function turnstileConfigStatus(): { siteKey: boolean; secretKey: boolean; lookalikes: string[] } {
  return {
    siteKey: envValue('TURNSTILE_SITE_KEY') !== null,
    secretKey: envValue('TURNSTILE_SECRET_KEY') !== null,
    lookalikes: Object.keys(process.env)
      .filter((k) => !['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'TURNSTILE_VERIFY_URL', 'TURNSTILE_ENABLED'].includes(k) && /TURNSTILE|CAPTCHA|CLOUDFLARE|CF_.*(SITE|SECRET)/i.test(k))
      .sort(),
  };
}

/** Cloudflare error codes that mean OUR configuration is wrong, not the visitor's check. */
const CONFIG_ERROR_CODES = ['missing-input-secret', 'invalid-input-secret'];

/**
 * Asks Cloudflare Siteverify whether this service's secret key is accepted, using a deliberately invalid
 * visitor token: a valid secret answers "invalid-input-response", a wrong one "invalid-input-secret".
 * Never returns or logs the secret.
 */
export async function checkTurnstileSecret(fetchImpl: typeof fetch = fetch, secretOverride?: string | null): Promise<'not-configured' | 'accepted' | 'rejected' | 'unreachable'> {
  const secret = secretOverride === undefined ? envValue('TURNSTILE_SECRET_KEY') : secretOverride?.trim() || null;
  if (!secret) return 'not-configured';
  try {
    const res = await fetchImpl(verifyUrl(), { method: 'POST', body: new URLSearchParams({ secret, response: 'flicker-config-check' }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000) });
    const body = (await res.json().catch(() => null)) as { success?: boolean; 'error-codes'?: string[] } | null;
    if (!body) return 'unreachable';
    const codes = body['error-codes'] ?? [];
    return codes.some((c) => CONFIG_ERROR_CODES.includes(c)) ? 'rejected' : 'accepted';
  } catch {
    return 'unreachable';
  }
}

export function turnstileEnabled(): boolean {
  return turnstileSiteKey() !== null;
}

function verifyUrl(): string {
  const raw = process.env.TURNSTILE_VERIFY_URL?.trim();
  if (!raw) return SITEVERIFY_URL;
  const u = new URL(raw);
  if (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)) return raw;
  return SITEVERIFY_URL;
}

export type TurnstileResult = { ok: true } | { ok: false; reason: 'missing' | 'invalid' | 'unavailable'; codes?: string[] };

/** Reads the token from the JSON body field `turnstileToken` or the x-turnstile-token header. */
export function tokenFrom(body: unknown, headers: Headers): string | null {
  const fromBody = body && typeof body === 'object' ? (body as Record<string, unknown>).turnstileToken : null;
  const t = typeof fromBody === 'string' && fromBody ? fromBody : headers.get(TOKEN_HEADER);
  return t && t.length <= 2048 ? t : null;
}

export async function verifyTurnstile(token: string | null, remoteIp?: string | null, fetchImpl: typeof fetch = fetch): Promise<TurnstileResult> {
  if (!turnstileEnabled()) return { ok: true };
  if (!token) return { ok: false, reason: 'missing' };
  const form = new URLSearchParams({ secret: envValue('TURNSTILE_SECRET_KEY')!, response: token });
  if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp);
  try {
    const res = await fetchImpl(verifyUrl(), { method: 'POST', body: form, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000) });
    const body = (await res.json().catch(() => null)) as { success?: boolean; 'error-codes'?: string[] } | null;
    if (!body) return { ok: false, reason: 'unavailable' };
    if (body.success === true) return { ok: true };
    const codes = body['error-codes'] ?? [];
    if (codes.some((c) => CONFIG_ERROR_CODES.includes(c))) {
      // Our secret key is wrong: refuse (fail closed) but say so in the server log, without the key.
      console.error(`[turnstile] Cloudflare rejected this service's TURNSTILE_SECRET_KEY (${codes.join(', ')}). Check the variable in Coolify.`);
      return { ok: false, reason: 'unavailable', codes };
    }
    // Visible in the service log (no token or key), so a rejected check can be explained.
    console.warn(`[turnstile] Siteverify refused a token: ${codes.join(', ') || 'no error code'}${typeof (body as { hostname?: string }).hostname === 'string' ? ` (hostname ${(body as { hostname?: string }).hostname})` : ''}.`);
    return { ok: false, reason: 'invalid', codes };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export const TURNSTILE_MESSAGES: Record<'missing' | 'invalid' | 'unavailable', string> = {
  missing: 'Please complete the security check.',
  invalid: 'The security check failed or expired. Please try again.',
  unavailable: 'The security check could not be verified right now. Please try again in a moment.',
};
