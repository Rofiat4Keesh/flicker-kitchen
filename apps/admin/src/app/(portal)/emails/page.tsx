import TestEmailForm from '@/components/TestEmailForm';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { getEmailOverview } from '@/server/operations';

export const metadata = { title: 'Emails' };
export const dynamic = 'force-dynamic';

const STATUS_TONE: Record<string, string> = {
  SENT: 'bg-emerald-50 text-emerald-800',
  FAILED: 'bg-red-50 text-red-800',
  QUEUED: 'bg-amber-50 text-amber-900',
  SENDING: 'bg-amber-50 text-amber-900',
  SKIPPED: 'bg-stone-100 text-stone-700',
};
const STATUS_LABEL: Record<string, string> = { SENT: 'Sent', FAILED: 'Failed (will retry)', QUEUED: 'Queued', SENDING: 'Sending', SKIPPED: 'Not sent (email off)' };

export default async function EmailsPage() {
  const admin = await requireAdmin('settings:view');
  const e = await getEmailOverview();
  const s = e.smtp;
  return (
    <>
      <PageHeader title="Emails" description="Order, receipt, password and shipping emails sent to customers, and notifications sent to staff." />
      <div className="mb-6 space-y-3">
        {s.enabled ? (
          <Notice>
            <span data-testid="email-provider">Email provider: SMTP connected.</span> Sender <strong>{s.from}</strong>
            {s.replyTo ? <>, replies go to <strong>{s.replyTo}</strong></> : null}. Server {s.host}:{s.port} ({s.security}{s.authenticated ? ', authenticated' : ''}).
            {' '}Staff notifications go to {e.adminRecipients.length ? e.adminRecipients.join(', ') : 'nobody (set ADMIN_NOTIFICATION_EMAIL)'}.
          </Notice>
        ) : (
          <Notice tone="warn">
            <span data-testid="email-provider">Email provider: not configured. The platform sends no email.</span> {s.reason}. Set the SMTP_* variables on both the Storefront and Admin services (docs/COOLIFY.md). Until then the order page, tracking page and support-created password links are used instead.
          </Notice>
        )}
        {s.enabled && <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200"><TestEmailForm defaultTo={admin.email} /></div>}
      </div>
      <TableWrap caption="Messages (last 30 days)">
        <thead><tr><th scope="col">Message</th><th scope="col">To</th><th scope="col">When</th><th scope="col">Sent</th><th scope="col">Failed</th><th scope="col">Total</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {e.messages.map((m) => (
            <tr key={m.kind}>
              <td className="font-medium">{m.name}</td>
              <td className="text-stone-600">{m.audience}</td>
              <td className="text-stone-600">{m.when}</td>
              <td className="tabular-nums">{m.sent}</td>
              <td className="tabular-nums">{m.failed}</td>
              <td className="tabular-nums">{m.total}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <div className="mt-8">
        <TableWrap caption="Recent emails">
          <thead><tr><th scope="col">Created</th><th scope="col">Type</th><th scope="col">To</th><th scope="col">Subject</th><th scope="col">Status</th><th scope="col">Detail</th></tr></thead>
          <tbody className="divide-y divide-stone-100" data-testid="email-log">
            {e.recent.length === 0 && <tr><td colSpan={6} className="text-stone-500">No emails yet.</td></tr>}
            {e.recent.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap text-stone-600">{formatDate(m.createdAt)}</td>
                <td className="text-stone-600">{m.kind.replace(/_/g, ' ').toLowerCase()}</td>
                <td>{m.toEmail}</td>
                <td>{m.subject}</td>
                <td><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[m.status] ?? ''}`}>{STATUS_LABEL[m.status] ?? m.status}</span></td>
                <td className="text-xs text-stone-600">{m.status === 'SENT' && m.sentAt ? `Sent ${formatDate(m.sentAt)}` : m.lastError ? `${m.lastError}${m.attempts ? ` (attempt ${m.attempts})` : ''}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </div>
    </>
  );
}
