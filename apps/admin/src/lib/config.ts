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
  get cookieSecure() {
    if (process.env.ADMIN_COOKIE_SECURE === 'false') return false;
    if (process.env.ADMIN_COOKIE_SECURE === 'true') return true;
    return process.env.NODE_ENV === 'production';
  },
  get lowStockThreshold() {
    return positiveInt(process.env.LOW_STOCK_THRESHOLD, 5);
  },
};

export const SESSION_COOKIE = 'fk_admin_session';

/** Turns a stored image URL into one the admin app can display (uploads are also served under /admin/uploads). */
export function adminAssetUrl(url: string): string {
  return url.startsWith('/uploads/') ? `${BASE_PATH}${url}` : url;
}
