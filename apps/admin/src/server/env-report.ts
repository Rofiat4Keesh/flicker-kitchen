/**
 * What this running container actually received from Coolify: for each variable the app needs, whether
 * it is set (never its value), similar names, and which Coolify resource/container this is. Used to find
 * keys that were saved in Coolify but never reached the app (wrong application, shared variable not
 * referenced, build-time only, typo in the name, or no redeploy since).
 */
const EXPECTED = [
  { name: 'DATABASE_URL', why: 'Database' },
  { name: 'CJ_API_KEY', why: 'CJdropshipping' },
  { name: 'TURNSTILE_SITE_KEY', why: 'Cloudflare Turnstile' },
  { name: 'TURNSTILE_SECRET_KEY', why: 'Cloudflare Turnstile' },
  { name: 'SMTP_HOST', why: 'Email' },
  { name: 'SMTP_PASSWORD', why: 'Email' },
  { name: 'AUTOMATION_SECRET', why: 'Scheduled sync' },
  { name: 'MPGS_MERCHANT_ID', why: 'Payments (test mode)' },
  { name: 'UPLOAD_DIR', why: 'Product images' },
] as const;

const RELEVANT = /^(CJ|TURNSTILE|SMTP|MPGS|AUTOMATION|ADMIN|NEXT_PUBLIC|UPLOAD|DATABASE|CLOUDFLARE|CF|CAPTCHA|COOLIFY|SOURCE_COMMIT|NODE_ENV|PORT)/i;

export function envReport() {
  const names = Object.keys(process.env);
  const set = (n: string) => Boolean(process.env[n]?.trim());
  const norm = (n: string) => n.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return {
    expected: EXPECTED.map((e) => ({
      ...e,
      set: set(e.name),
      // e.g. "cj_api_key", "CJ_API_KEY " or "CJAPIKEY": same letters, different spelling.
      misspelt: names.filter((n) => n !== e.name && norm(n) === norm(e.name)),
    })),
    relevantNames: names.filter((n) => RELEVANT.test(n.trim())).sort(),
    container: process.env.COOLIFY_CONTAINER_NAME ?? process.env.HOSTNAME ?? null,
    resource: process.env.COOLIFY_RESOURCE_UUID ?? null,
    commit: process.env.SOURCE_COMMIT ?? null,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
  };
}
