import Link from 'next/link';
import ReviewModeration from '@/components/ReviewModeration';
import { Badge, EmptyState, PageHeader, Pagination } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { listReviews } from '@/server/reviews';

export const metadata = { title: 'Reviews' };
const TABS = [['PENDING', 'Waiting'], ['APPROVED', 'Published'], ['REJECTED', 'Rejected'], ['', 'All']] as const;
const TONE: Record<string, string> = { PENDING: 'PENDING', APPROVED: 'ACTIVE', REJECTED: 'ARCHIVED' };

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin('reviews:moderate');
  const sp = await searchParams;
  const status = sp.status === undefined ? 'PENDING' : (['PENDING', 'APPROVED', 'REJECTED'].includes(sp.status) ? sp.status : '');
  const data = await listReviews({ status: (status || null) as 'PENDING' | 'APPROVED' | 'REJECTED' | null, page: Math.max(1, Number(sp.page) || 1) });
  const showEmail = can(admin.role, 'customers:view');
  return (
    <>
      <PageHeader title="Reviews" description="Reviews come only from customers who received the product. They appear in the shop after you publish them." />
      <nav aria-label="Filter reviews" className="mb-4 flex flex-wrap gap-2 text-sm">
        {TABS.map(([v, label]) => <Link key={label} href={`/reviews?status=${v}`} aria-current={status === v ? 'page' : undefined} className={status === v ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'}>{label}{v === 'PENDING' && data.pending ? ` (${data.pending})` : ''}</Link>)}
      </nav>
      {data.items.length === 0 ? <EmptyState title="No reviews here" /> : (
        <ul className="space-y-3">
          {data.items.map((r) => (
            <li key={r.id} className="fk-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm"><span className="text-flicker-orange">{'★'.repeat(r.rating)}</span><span className="text-stone-300">{'★'.repeat(5 - r.rating)}</span> <a className="fk-link" href={`/products/${r.product.slug}`} target="_blank" rel="noreferrer">{r.product.name}</a></p>
                  <p className="text-xs text-stone-500">{r.displayName}{showEmail ? ` · ${r.customer.email}` : ''} · {formatDate(r.createdAt)} · verified purchase</p>
                </div>
                <Badge value={TONE[r.status]} label={r.status === 'PENDING' ? 'Waiting' : r.status === 'APPROVED' ? 'Published' : 'Rejected'} />
              </div>
              {r.title && <p className="mt-2 font-semibold text-flicker-indigo">{r.title}</p>}
              <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{r.body}</p>
              {r.moderatedByName && <p className="mt-2 text-xs text-stone-500">Last decision by {r.moderatedByName}, {formatDate(r.moderatedAt)}</p>}
              <div className="mt-3"><ReviewModeration reviewId={r.id} status={r.status} /></div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={data.page} pageCount={data.pageCount} basePath="/reviews" params={{ status }} />
    </>
  );
}
