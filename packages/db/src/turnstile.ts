/**
 * Cloudflare Turnstile (CAPTCHA) server-side verification, shared by the Storefront and Admin Portal.
 *
 * - Enabled only when both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set (otherwise forms work
 *   without a challenge, as before). The secret never leaves the server.
 * - Every protected form sends the widget's one-time token; the server checks it with Cloudflare's
 *   Siteverify API before doing anything else. Network errors fail closed (the request is refused).
 * - TURNSTILE_VERIFY_URL may point to a local mock for automated tests (localhost only).
 */
export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TOKEN_HEADER = 'x-turnstile-token';

export function turnstileSiteKey(): string | null {
  const site = process.env.TURNSTILE_SITE_KEY?.trim();
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  return site && secret ? site : null;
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
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token });
  if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp);
  try {
    const res = await fetchImpl(verifyUrl(), { method: 'POST', body: form, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000) });
    const body = (await res.json().catch(() => null)) as { success?: boolean; 'error-codes'?: string[] } | null;
    if (!body) return { ok: false, reason: 'unavailable' };
    return body.success === true ? { ok: true } : { ok: false, reason: 'invalid', codes: body['error-codes'] ?? [] };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export const TURNSTILE_MESSAGES: Record<'missing' | 'invalid' | 'unavailable', string> = {
  missing: 'Please complete the security check.',
  invalid: 'The security check failed or expired. Please try again.',
  unavailable: 'The security check could not be verified right now. Please try again in a moment.',
};
