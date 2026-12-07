import CookieSettingsForm from '@/components/CookieSettingsForm';
import { PageHeader, StatCard, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { consentStats, cookieSettingsHistory, currentCookieSettings, recentConsents } from '@/server/cookies';

export const metadata = { title: 'Cookie consent' };

const ACTION_LABEL: Record<string, string> = { ACCEPT_ALL: 'Accepted all', REJECT_NON_ESSENTIAL: 'Rejected non-essential', CUSTOM: 'Chose categories', WITHDRAW: 'Withdrew consent' };
const yesNo = (b: boolean) => (b ? 'Yes' : 'No');

export default async function CookiesPage() {
  const admin = await requireAdmin('policies:manage');
  const [current, history, stats, recent] = await Promise.all([currentCookieSettings(), cookieSettingsHistory(), consentStats(30), recentConsents(25)]);
  return (
    <>
      <PageHeader title="Cookie consent" description="Banner and category texts, how long choices last, and anonymous consent records. Records hold a random id only: no IP address, device or customer identity." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Decisions (30 days)" value={stats.total} />
        <StatCard label="Accepted all" value={stats.counts.ACCEPT_ALL ?? 0} />
        <StatCard label="Rejected non-essential" value={stats.counts.REJECT_NON_ESSENTIAL ?? 0} />
        <StatCard label="Chose categories / withdrew" value={`${stats.counts.CUSTOM ?? 0} / ${stats.counts.WITHDRAW ?? 0}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <section className="fk-card xl:col-span-3" aria-labelledby="settings">
          <h2 id="settings" className="mb-1 text-lg font-semibold text-flicker-indigo">Settings</h2>
          <p className="mb-4 text-sm text-stone-600">{current ? `Version ${current.version} · consent version ${current.consentVersion} · saved by ${current.createdByName}, ${formatDate(current.createdAt)}` : 'Not initialised yet: restart the Admin Portal.'}</p>
          {current && <CookieSettingsForm canEdit={can(admin.role, 'policies:publish')} initial={{ bannerText: current.bannerText, necessaryText: current.necessaryText, functionalText: current.functionalText, analyticsText: current.analyticsText, marketingText: current.marketingText, consentDurationDays: current.consentDurationDays }} />}
        </section>
        <section className="xl:col-span-2" aria-labelledby="hist">
          <h2 id="hist" className="mb-3 text-lg font-semibold text-flicker-indigo">Settings history</h2>
          <ol className="space-y-2 text-sm">
            {history.map((h) => <li key={h.id} className="rounded-xl bg-white p-3 shadow-soft"><span className="font-semibold text-flicker-indigo">v{h.version}</span> · consent v{h.consentVersion} · {h.consentDurationDays} days<div className="text-xs text-stone-500">{h.createdByName}, {formatDate(h.createdAt)}{h.changeNote ? ` · ${h.changeNote}` : ''}</div></li>)}
          </ol>
        </section>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold text-flicker-indigo">Recent consent records</h2>
      <TableWrap caption="Recent consent records">
        <thead><tr><th scope="col">When</th><th scope="col">Visitor id</th><th scope="col">Decision</th><th scope="col">Functional</th><th scope="col">Analytics</th><th scope="col">Marketing</th><th scope="col">Consent version</th><th scope="col">Expires</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {recent.length === 0 ? <tr><td colSpan={8} className="text-center text-stone-500">No consent decisions recorded yet.</td></tr> : recent.map((c) => (
            <tr key={c.id}>
              <td className="text-stone-600">{formatDate(c.createdAt)}</td>
              <td className="font-mono text-xs text-stone-600">{c.consentId.slice(0, 8)}…</td>
              <td>{ACTION_LABEL[c.action]}</td>
              <td>{yesNo(c.functional)}</td><td>{yesNo(c.analytics)}</td><td>{yesNo(c.marketing)}</td>
              <td>{c.consentVersion}</td>
              <td className="text-stone-600">{formatDate(c.expiresAt, false)}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
