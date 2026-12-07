import Link from 'next/link';
import NewPolicyForm from '@/components/NewPolicyForm';
import { Badge, EmptyState, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { listPolicies } from '@/server/policies';

export const metadata = { title: 'Policies' };

export default async function PoliciesPage() {
  await requireAdmin('policies:manage');
  const policies = await listPolicies();
  return (
    <>
      <PageHeader title="Policies" description="Customer-facing policies. Drafts are only visible here; customers see a policy only after it is approved and published." />
      <div className="mb-6"><Notice tone="warn">The initial texts are drafts for management and legal review. Items marked [TO CONFIRM…] must be replaced with confirmed business decisions; a draft containing them cannot be approved.</Notice></div>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          {policies.length === 0 ? <EmptyState title="No policies yet">Restart the Admin Portal to create the initial drafts, or add one.</EmptyState> : (
            <TableWrap caption="Policies">
              <thead><tr><th scope="col">Policy</th><th scope="col">In the shop</th><th scope="col">Latest version</th><th scope="col">Updated</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {policies.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="fk-link" href={`/policies/${p.id}`}>{p.title}</Link><div className="text-xs text-stone-500">/policies/{p.slug}</div></td>
                    <td>{p.published ? <Badge value="ACTIVE" label={`Published v${p.published.version}`} /> : <Badge value="ARCHIVED" label="Not published" />}</td>
                    <td>{p.latest ? <Badge value={p.latest.status === 'DRAFT' ? 'DRAFT' : 'PAID'} label={`v${p.latest.version} ${p.latest.status === 'DRAFT' ? 'draft' : 'approved'}`} /> : '—'}</td>
                    <td className="text-stone-600">{formatDate(p.latest?.updatedAt ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </div>
        <section className="fk-card xl:col-span-2" aria-labelledby="new-policy">
          <h2 id="new-policy" className="mb-4 text-lg font-semibold text-flicker-indigo">Add a policy</h2>
          <NewPolicyForm />
        </section>
      </div>
    </>
  );
}
