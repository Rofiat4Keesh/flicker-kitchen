import Link from 'next/link';
import PolicyActions from '@/components/PolicyActions';
import PolicyContent from '@/components/PolicyContent';
import PolicyEditor from '@/components/PolicyEditor';
import { Badge, Notice, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { countToConfirm, getRevision } from '@/server/policies';

export const metadata = { title: 'Policy version' };

export default async function RevisionPage({ params }: { params: Promise<{ id: string; revisionId: string }> }) {
  const admin = await requireAdmin('policies:manage');
  const { id, revisionId } = await params;
  const rev = await getRevision(id, revisionId);
  const canPublish = can(admin.role, 'policies:publish');
  const isPublished = rev.policy.publishedRevisionId === rev.id;
  const open = countToConfirm(rev.title) + countToConfirm(rev.body);
  const actions = [
    ...(rev.status === 'DRAFT' && canPublish ? [{ label: 'Approve this version', path: `/revisions/${rev.id}/approve`, tone: 'primary' as const, confirm: 'Approve this version? It will be locked; later changes need a new draft. Save your edits first.' }] : []),
    ...(rev.status === 'APPROVED' && !isPublished && canPublish ? [{ label: 'Publish to the shop', path: `/revisions/${rev.id}/publish`, tone: 'primary' as const, confirm: 'Publish this version? It replaces the version customers currently see.' }] : []),
    ...(rev.status === 'APPROVED' ? [{ label: 'Start a new draft from this version', path: '/revisions', json: { fromRevisionId: rev.id }, openNewRevision: true }] : []),
  ];
  return (
    <>
      <Link href={`/policies/${id}`} className="fk-link text-sm">← {rev.policy.title}</Link>
      <PageHeader title={`Version ${rev.version}`} description={rev.status === 'DRAFT' ? 'Draft: edit, preview and save. Approval locks the text.' : 'Approved versions are locked and kept for the record.'}
        actions={<div className="flex gap-1"><Badge value={rev.status === 'DRAFT' ? 'DRAFT' : 'PAID'} label={rev.status === 'DRAFT' ? 'Draft' : 'Approved'} />{isPublished && <Badge value="ACTIVE" label="Published" />}</div>} />
      <dl className="mb-6 grid gap-2 text-sm sm:grid-cols-4">
        <div><dt className="text-stone-500">Written by</dt><dd>{rev.createdByName}{rev.updatedByName && rev.updatedByName !== rev.createdByName ? `, edited by ${rev.updatedByName}` : ''}</dd></div>
        <div><dt className="text-stone-500">Last saved</dt><dd>{formatDate(rev.updatedAt)}</dd></div>
        <div><dt className="text-stone-500">Approved</dt><dd>{rev.approvedByName ? `${rev.approvedByName}, ${formatDate(rev.approvedAt)}` : '—'}</dd></div>
        <div><dt className="text-stone-500">Effective date</dt><dd>{rev.effectiveDate ? formatDate(rev.effectiveDate, false) : 'Publication date'}</dd></div>
      </dl>
      {rev.status === 'DRAFT' && !canPublish && <div className="mb-4"><Notice>You can edit and save this draft. A Super Admin or Admin approves and publishes it.</Notice></div>}
      {rev.status === 'DRAFT' && open > 0 && canPublish && <div className="mb-4"><Notice tone="warn">{open} [TO CONFIRM…] item{open === 1 ? '' : 's'} left: approval is blocked until each one is replaced with a confirmed decision.</Notice></div>}
      <div className="mb-6"><PolicyActions policyId={id} actions={actions} /></div>
      {rev.status === 'DRAFT' ? (
        <section className="fk-card"><PolicyEditor policyId={id} revisionId={rev.id} initial={{ title: rev.title, body: rev.body, changeNote: rev.changeNote ?? '', effectiveDate: rev.effectiveDate ? rev.effectiveDate.toISOString().slice(0, 10) : '' }} /></section>
      ) : (
        <article className="fk-card"><h2 className="mb-4 text-2xl font-semibold text-flicker-indigo">{rev.title}</h2><PolicyContent body={rev.body} /></article>
      )}
    </>
  );
}
