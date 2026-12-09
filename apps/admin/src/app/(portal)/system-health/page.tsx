import Link from 'next/link';
import ShopConnectionCheck from '@/components/ShopConnectionCheck';
import { PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { getSystemHealth } from '@/server/operations';

export const metadata = { title: 'System health' };

function uptime(s: number) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, (d || h) && `${h}h`, `${m}m`].filter(Boolean).join(' ');
}

export default async function SystemHealthPage() {
  await requireAdmin('settings:view');
  const h = await getSystemHealth();
  const failing = h.checks.filter((c) => !c.ok).length;
  return (
    <>
      <PageHeader
        title="System health"
        description={`Live checks run when this page loads (${formatDate(h.runtime.checkedAt)}). ${failing === 0 ? 'Everything checked is working.' : `${failing} check${failing === 1 ? ' needs' : 's need'} attention.`}`}
        actions={<Link className="fk-btn-secondary" href="/system-health">Run checks again</Link>}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="fk-card" aria-labelledby="checks">
          <h2 id="checks" className="mb-2 text-lg font-semibold text-flicker-indigo">Checks</h2>
          <ul className="divide-y divide-stone-100" data-testid="health-checks">
            {h.checks.map((c) => (
              <li key={c.id} className="flex gap-3 py-3" data-check={c.id} data-ok={c.ok}>
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${c.ok ? 'bg-flicker-sage' : 'bg-flicker-orange'}`} aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-stone-900">{c.label}: <span className={c.ok ? 'text-flicker-indigo' : 'text-flicker-orange-deep'}>{c.ok ? 'OK' : 'Needs attention'}</span></p>
                  <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-6">
          <section className="fk-card space-y-3" aria-labelledby="shop">
            <h2 id="shop" className="text-lg font-semibold text-flicker-indigo">Storefront connection</h2>
            <p className="text-sm text-stone-600">Asks the Storefront&apos;s health endpoint what it sees in the database and compares it with the Admin Portal.</p>
            {h.snapshot ? <ShopConnectionCheck admin={h.snapshot} /> : <p className="text-sm text-flicker-orange-deep">Skipped: the Admin Portal cannot reach the database.</p>}
          </section>
          <section className="fk-card" aria-labelledby="runtime">
            <h2 id="runtime" className="mb-2 text-lg font-semibold text-flicker-indigo">Admin Portal server</h2>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-stone-600">Environment</dt><dd>{h.runtime.env}</dd>
              <dt className="text-stone-600">Node.js</dt><dd>{h.runtime.node}</dd>
              <dt className="text-stone-600">Up for</dt><dd>{uptime(h.runtime.uptimeSeconds)}</dd>
              <dt className="text-stone-600">Memory</dt><dd>{h.runtime.rssMb} MB ({h.runtime.heapMb} MB heap)</dd>
              <dt className="text-stone-600">Migrations</dt><dd>{h.migrations.applied} applied{h.migrations.latestAt ? `, latest ${formatDate(h.migrations.latestAt)}` : ''}</dd>
            </dl>
          </section>
          <p className="text-sm text-stone-600">Configuration details are on <Link className="fk-link" href="/settings">Settings</Link>; external connections on <Link className="fk-link" href="/integrations">API &amp; integrations</Link>.</p>
        </div>
      </div>
    </>
  );
}
