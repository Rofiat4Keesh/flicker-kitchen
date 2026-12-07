import { ResetForm } from '@/components/AccountForms';
import PageShell from '@/components/PageShell';

export const metadata = { title: 'Choose a new password | FLICKER', robots: { index: false } };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <PageShell narrow eyebrow="Account help" title="Choose a new password">
      <div className="rounded-2xl bg-white p-6 shadow-soft">{token ? <ResetForm token={token} /> : <p className="text-sm text-stone-700">This link is incomplete. Please use the full link we sent you.</p>}</div>
    </PageShell>
  );
}
