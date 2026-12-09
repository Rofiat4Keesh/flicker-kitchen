import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { getNotifications } from '@/server/operations';

export const metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const admin = await requireAdmin('dashboard:view');
  const alerts = await getNotifications(admin.role);
  return (
    <>
      <PageHeader title="Notifications" description="Work that needs attention now, worked out live from the shop's data. You only see items your role can act on." />
      {alerts.length === 0 ? (
        <EmptyState title="All clear">Nothing needs your attention right now.</EmptyState>
      ) : (
        <ul className="space-y-3" data-testid="notifications">
          {alerts.map((a) => (
            <li key={a.id}>
              <Link href={a.href} className="fk-card flex items-start gap-4 transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo">
                <span className={`mt-0.5 inline-flex min-w-10 justify-center rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums ${a.tone === 'warn' ? 'bg-flicker-orange-light text-flicker-orange-deep' : 'bg-flicker-grey text-flicker-indigo'}`}>{a.count}</span>
                <span>
                  <span className="block font-semibold text-flicker-indigo">{a.title}</span>
                  <span className="block text-sm text-stone-600">{a.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-stone-500">Notifications are shown in the Admin Portal only. No email, SMS or push messages are sent (no provider is configured).</p>
    </>
  );
}
