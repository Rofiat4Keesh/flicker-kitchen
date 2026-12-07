/** Central, server-side configuration for the Admin Portal. */
export const BASE_PATH = '/admin';

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export const config = {
  get sessionTtlHours() {
    return positiveInt(process.env.ADMIN_SESSION_TTL_HOURS, 12);
  },
  get lowStockThreshold() {
    return positiveInt(process.env.LOW_STOCK_THRESHOLD, 5);
  },
};

export const SESSION_COOKIE = 'fk_admin_session';

/**
 * Whether the session cookie gets the Secure flag. Browsers silently drop Secure cookies on plain
 * http:// sites, which made sign-in loop back to the login page on http preview hosts. So by default
 * the flag follows the protocol the visitor actually used (X-Forwarded-Proto from Coolify's proxy,
 * otherwise the request URL). ADMIN_COOKIE_SECURE=true|false overrides this.
 */
export function cookieSecureFor(req: { headers: Headers; nextUrl?: { protocol: string }; url?: string }): boolean {
  if (process.env.ADMIN_COOKIE_SECURE === 'false') return false;
  if (process.env.ADMIN_COOKIE_SECURE === 'true') return true;
  const forwarded = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === 'https';
  const protocol = req.nextUrl?.protocol ?? (req.url ? new URL(req.url).protocol : 'http:');
  return protocol === 'https:';
}

/** Turns a stored image URL into one the admin app can display (uploads are also served under /admin/uploads). */
export function adminAssetUrl(url: string): string {
  return url.startsWith('/uploads/') ? `${BASE_PATH}${url}` : url;
}
