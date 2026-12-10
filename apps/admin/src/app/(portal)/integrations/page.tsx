import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import TurnstileCheck from '@/components/TurnstileCheck';
import { requireAdmin } from '@/lib/auth/current';
import { getIntegrations, type Integration } from '@/server/operations';

export const metadata = { title: 'API & integrations' };

const STATUS: Record<Integration['status'], { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-800' },
  inactive: { label: 'Off', cls: 'bg-stone-100 text-stone-700' },
  manual: { label: 'Manual', cls: 'bg-flicker-grey text-flicker-indigo' },
  'not-configured': { label: 'Not configured', cls: 'bg-flicker-orange-light text-flicker-orange-deep' },
};

export default async function IntegrationsPage() {
  await requireAdmin('settings:view');
  const items = await getIntegrations();
  return (
    <>
      <PageHeader title="API & integrations" description="Every external service and endpoint the platform uses, with its current status. Credentials are set by DevOps as server environment variables and are never shown here." />
      <ul className="grid gap-4 lg:grid-cols-2" data-testid="integrations">
        {items.map((i) => (
          <li key={i.name} className="fk-card space-y-2" data-status={i.status}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-flicker-indigo">{i.name}</h2>
                <p className="text-xs text-stone-500">{i.kind}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
            </div>
            <p className="text-sm text-stone-700 [overflow-wrap:anywhere]">{i.detail}</p>
            {i.href && <Link className="fk-link text-sm" href={i.href}>Open</Link>}
          </li>
        ))}
      </ul>
      <TurnstileCheck />
    </>
  );
}
