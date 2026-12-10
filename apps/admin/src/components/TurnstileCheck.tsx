'use client';
import { useState } from 'react';
import { api } from './api-client';

type AdminCheck = { siteKey: boolean; secretKey: boolean; lookalikes: string[]; cloudflare: 'not-configured' | 'accepted' | 'rejected' | 'unreachable' };
type Result = { admin?: AdminCheck; adminError?: string; adminSiteKey: string | null; shopSiteKey: string | null | 'unreachable'; shopForged: 'refused' | 'misconfigured' | 'not-protected' | 'unknown' };

const yes = (b: boolean) => (b ? 'set' : 'MISSING');
const CF: Record<AdminCheck['cloudflare'], string> = {
  'not-configured': 'not checked (secret key missing)',
  accepted: 'Cloudflare accepts the secret key',
  rejected: 'Cloudflare REJECTS the secret key: it is wrong or from another Turnstile widget',
  unreachable: 'Cloudflare could not be reached from the server',
};

/**
 * Checks Turnstile on both services without exposing a key: the Admin service reports which variables it
 * has and whether Cloudflare accepts its secret; the Storefront is checked through its public site-key
 * endpoint and by sending a deliberately forged token to its order-tracking form (which must be refused).
 */
export default function TurnstileCheck() {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  async function run() {
    setBusy(true);
    const [adm, adminKey, shopKey, forged] = await Promise.all([
      api<AdminCheck>('/security/turnstile-check', { method: 'POST' }),
      fetch('/admin/api/auth/turnstile', { cache: 'no-store' }).then((x) => x.json()).then((b) => (b?.data?.siteKey ?? null) as string | null).catch(() => null),
      fetch('/api/security/turnstile', { cache: 'no-store' }).then((x) => x.json()).then((b) => (b?.data?.siteKey ?? null) as string | null).catch(() => 'unreachable' as const),
      fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderNumber: 'FK-CHECK', email: 'check@example.invalid', turnstileToken: 'forged-config-check' }) })
        .then(async (x) => {
          const b = (await x.json().catch(() => null)) as { error?: string } | null;
          if (x.status === 503) return 'misconfigured' as const;
          if (x.status === 400 && /security check/i.test(b?.error ?? '')) return 'refused' as const;
          if (x.status === 404) return 'not-protected' as const;
          return 'unknown' as const;
        })
        .catch(() => 'unknown' as const),
    ]);
    setR({ admin: adm.ok ? adm.data : undefined, adminError: adm.ok ? undefined : adm.error, adminSiteKey: adminKey, shopSiteKey: shopKey, shopForged: forged });
    setBusy(false);
  }
  const short = (k: string | null | 'unreachable') => (k === 'unreachable' ? 'shop did not answer' : k ? `on (site key ${k.slice(0, 6)}…)` : 'OFF');
  return (
    <section className="fk-card mt-6 space-y-3" aria-labelledby="ts-check" data-testid="turnstile-check">
      <h2 id="ts-check" className="font-semibold text-flicker-indigo">Check Cloudflare Turnstile on both services</h2>
      <p className="text-sm text-stone-700">Shows which Turnstile variables each service has (never their values), asks Cloudflare whether the Admin secret key is accepted, and sends a forged token to the shop&apos;s order-tracking form, which must be refused.</p>
      <button type="button" className="fk-btn-secondary" disabled={busy} onClick={run}>{busy ? 'Checking…' : 'Run Turnstile check'}</button>
      {r && (
        <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="turnstile-check-result">
          <li><strong>Admin service:</strong> {r.admin ? <>TURNSTILE_SITE_KEY {yes(r.admin.siteKey)}, TURNSTILE_SECRET_KEY {yes(r.admin.secretKey)}; {CF[r.admin.cloudflare]}.{r.admin.lookalikes.length > 0 && <> Similar variables found: <code>{r.admin.lookalikes.join(', ')}</code> (rename to the exact names above).</>}</> : r.adminError}</li>
          <li><strong>Admin sign-in:</strong> {short(r.adminSiteKey)}</li>
          <li><strong>Storefront:</strong> {short(r.shopSiteKey)}; forged token {r.shopForged === 'refused' ? 'refused by the server (protection works)' : r.shopForged === 'misconfigured' ? 'refused, but the Storefront secret key is wrong or Cloudflare is unreachable (see the Storefront log)' : r.shopForged === 'not-protected' ? 'NOT checked: the Storefront has no Turnstile keys' : 'gave an unexpected answer'}.</li>
          {typeof r.shopSiteKey === 'string' && r.shopSiteKey !== 'unreachable' && r.adminSiteKey && r.shopSiteKey !== r.adminSiteKey && <li className="text-red-700">The two services use different site keys. Use the same widget&apos;s keys on both.</li>}
          <li className="text-stone-600">Cloudflare only shows the widget on hostnames listed for it in Cloudflare → Turnstile → your widget → Hostnames (add this site&apos;s host: <code>{typeof window !== 'undefined' ? window.location.hostname : ''}</code>).</li>
        </ul>
      )}
    </section>
  );
}
