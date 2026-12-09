import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { getEmailOverview } from '@/server/operations';

export const metadata = { title: 'Emails' };

export default async function EmailsPage() {
  await requireAdmin('settings:view');
  const e = await getEmailOverview();
  return (
    <>
      <PageHeader title="Emails" description="Messages the platform would send to customers and staff, and what happens instead while no email provider is connected." />
      <div className="mb-6">
        <Notice tone="warn"><span data-testid="email-provider">Email provider: not configured. The platform sends no email.</span> Connecting one (for example an SMTP or transactional email service) needs management approval and the provider&apos;s credentials; nothing is sent until then.</Notice>
      </div>
      <TableWrap caption="Customer and staff messages">
        <thead><tr><th scope="col">Message</th><th scope="col">To</th><th scope="col">Last 30 days</th><th scope="col">Status</th><th scope="col">What happens instead</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {e.messages.map((m) => (
            <tr key={m.name}>
              <td className="font-medium">{m.name}</td>
              <td className="text-stone-600">{m.audience}</td>
              <td className="tabular-nums">{m.events} {m.events === 1 ? 'event' : 'events'}</td>
              <td><span className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">Not sent</span></td>
              <td className="text-stone-600">{m.instead}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
