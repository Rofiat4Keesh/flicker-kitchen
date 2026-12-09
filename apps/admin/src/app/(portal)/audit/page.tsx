import Link from 'next/link';
import { EmptyState, PageHeader, Pagination, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { listAudit } from '@/server/audit';

export const metadata = { title: 'Activity' };

const TYPES = ['Policy', 'CookieSettings', 'AdminUser', 'Product', 'Category', 'Order', 'ExchangeRate', 'ShippingZone', 'ShippingSettings', 'Courier', 'Supplier', 'DispatchLocation', 'Review', 'Customer'];

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('audit:view');
  const sp = await searchParams;
  const entityType = TYPES.includes(sp.type ?? '') ? sp.type! : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await listAudit({ entityType, page });
  return (
    <>
      <PageHeader title="Activity" description="Who changed what, and when. Passwords and tokens are never recorded." />
      <nav aria-label="Filter by area" className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link className={!entityType ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} href="/audit">All</Link>
        {TYPES.map((t) => <Link key={t} className={entityType === t ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} href={`/audit?type=${t}`}>{t}</Link>)}
      </nav>
      {data.items.length === 0 ? <EmptyState title="Nothing recorded yet" /> : (
        <TableWrap caption="Activity log">
          <thead><tr><th scope="col">When</th><th scope="col">Staff member</th><th scope="col">Area</th><th scope="col">What happened</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {data.items.map((e) => <tr key={e.id}><td className="whitespace-nowrap text-stone-600">{formatDate(e.createdAt)}</td><td>{e.adminName}</td><td className="text-stone-600">{e.entityType}</td><td>{e.summary}</td></tr>)}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={data.page} pageCount={data.pageCount} basePath="/audit" params={{ type: entityType ?? undefined }} />
    </>
  );
}
