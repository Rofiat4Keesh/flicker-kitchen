import Link from 'next/link';
import PolicyActions from '@/components/PolicyActions';
import { Badge, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { auditFor } from '@/server/audit';
import { getPolicy } from '@/server/policies';

export const metadata = { title: 'Policy' };

export default async function PolicyPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin('policies:manage');
  const { id } = await params;
  const policy = await getPolicy(id);
  const history = can(admin.role, 'audit:view') ? await auditFor('Policy', id) : [];
  const openDraft = policy.revisions.find((r) => r.status === 'DRAFT');
  const published = policy.revisions.find((r) => r.id === policy.publishedRevisionId);
  const actions = [
    ...(!openDraft ? [{ label: 'Start a new draft', path: '/revisions', openNewRevision: true, tone: 'primary' as const }] : []),
    ...(published && can(admin.role, 'policies:publish') ? [{ label: 'Unpublish', path: '/unpublish', confirm: 'Remove this policy from the shop? Customers will see that it is being updated.' }] : []),
  ];
  return (
    <>
      <Link href="/policies" className="fk-link text-sm">← Policies</Link>
      <PageHeader title={policy.title} description={`Shown in the shop at /policies/${policy.slug} once published.`}
        actions={published ? <a className="fk-btn-secondary" href={`/policies/${policy.slug}`} target="_blank" rel="noreferrer">View in shop</a> : undefined} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="fk-card">
          <h2 className="text-sm font-semibold uppercase tracking-[.14em] text-stone-500">In the shop</h2>
          <p className="mt-2 text-flicker-indigo">{published ? `Version ${published.version}, effective ${formatDate(published.effectiveDate, false)}` : 'Not published. Customers see a “being prepared” notice.'}</p>
        </div>
        <div className="fk-card">
          <h2 className="text-sm font-semibold uppercase tracking-[.14em] text-stone-500">Open draft</h2>
          <p className="mt-2 text-flicker-indigo">{openDraft ? <Link className="fk-link" href={`/policies/${id}/revisions/${openDraft.id}`}>Version {openDraft.version}: continue editing</Link> : 'None'}</p>
        </div>
      </div>
      <div className="mb-6"><PolicyActions policyId={id} actions={actions} /></div>

      <h2 className="mb-3 text-lg font-semibold text-flicker-indigo">Revision history</h2>
      <TableWrap caption="Revision history">
        <thead><tr><th scope="col">Version</th><th scope="col">Status</th><th scope="col">Effective</th><th scope="col">Written by</th><th scope="col">Approved by</th><th scope="col">Change note</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {policy.revisions.map((r) => (
            <tr key={r.id}>
              <td><Link className="fk-link" href={`/policies/${id}/revisions/${r.id}`}>v{r.version}</Link></td>
              <td className="space-x-1">
                <Badge value={r.status === 'DRAFT' ? 'DRAFT' : 'PAID'} label={r.status === 'DRAFT' ? 'Draft' : 'Approved'} />
                {r.id === policy.publishedRevisionId && <Badge value="ACTIVE" label="Published" />}
                {r.firstPublishedAt && r.id !== policy.publishedRevisionId && <Badge value="ARCHIVED" label="Previously published" />}
              </td>
              <td className="text-stone-600">{formatDate(r.effectiveDate, false)}</td>
              <td className="text-stone-600">{r.updatedByName ?? r.createdByName}<div className="text-xs">{formatDate(r.updatedAt)}</div></td>
              <td className="text-stone-600">{r.approvedByName ?? '—'}{r.approvedAt && <div className="text-xs">{formatDate(r.approvedAt)}</div>}</td>
              <td className="max-w-xs text-stone-600">{r.changeNote ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>

      {history.length > 0 && (
        <section className="mt-8" aria-labelledby="audit"><h2 id="audit" className="mb-3 text-lg font-semibold text-flicker-indigo">Activity</h2>
          <ol className="space-y-2 text-sm">{history.map((h) => <li key={h.id}><span className="text-stone-800">{h.summary}</span> <span className="text-xs text-stone-500">{formatDate(h.createdAt)} · {h.adminName}</span></li>)}</ol>
        </section>
      )}
    </>
  );
}
