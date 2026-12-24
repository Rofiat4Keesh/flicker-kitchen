import Link from 'next/link';
import PageShell from '@/components/PageShell';
import LegalEntity from '@/components/LegalEntity';
import { listPolicies } from '@/lib/policies';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Policies | FLICKER', alternates: { canonical: '/policies' } };

export default async function PoliciesIndex() {
  const policies = await listPolicies();
  return (
    <PageShell eyebrow="Customer care" title="Policies" intro="How we handle orders, delivery, payments, returns and your personal information.">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {policies.map((p) => (
          <li key={p.slug}>
            <Link href={`/policies/${p.slug}`} className="block h-full rounded-2xl bg-white p-5 shadow-soft transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange">
              <span className="font-heading font-semibold text-flicker-indigo">{p.title}</span>
              <span className="mt-1 block text-xs text-stone-500">{p.published ? 'Published' : 'Being prepared'}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LegalEntity />
    </PageShell>
  );
}
