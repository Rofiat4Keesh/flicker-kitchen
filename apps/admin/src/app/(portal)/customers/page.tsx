import Link from 'next/link';
import { EmptyState, PageHeader, Pagination, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { listCustomers } from '@/server/customers';

export const metadata = { title: 'Customers' };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('customers:view');
  const sp = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const r = await listCustomers({ q: sp.q?.slice(0, 200) || null, page });
  return (
    <>
      <PageHeader title="Customers" description={`${r.total} customer(s). Read-only.`} />
      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-soft" role="search" aria-label="Search customers">
        <div className="min-w-[14rem] flex-1">
          <label htmlFor="q" className="fk-label">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Name, email or phone" className="fk-input" />
        </div>
        <button type="submit" className="fk-btn-primary">Search</button>
        <Link href="/customers" className="fk-btn-secondary">Reset</Link>
      </form>
      {r.items.length === 0 ? (
        <EmptyState title="No customers found">Customers appear when accounts and checkout are live.</EmptyState>
      ) : (
        <TableWrap caption="Customers">
          <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Phone</th><th scope="col" className="text-right">Orders</th><th scope="col">Joined</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {r.items.map((c) => (
              <tr key={c.id}>
                <td><Link className="fk-link" href={`/customers/${c.id}`}>{[c.firstName, c.lastName].filter(Boolean).join(' ') || '—'}</Link></td>
                <td>{c.email}</td>
                <td className="text-stone-600">{c.phone ?? '—'}</td>
                <td className="text-right tabular-nums">{c._count.orders}</td>
                <td className="whitespace-nowrap text-stone-600">{formatDate(c.createdAt, false)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={r.page} pageCount={r.pageCount} basePath="/customers" params={{ q: sp.q }} />
    </>
  );
}
