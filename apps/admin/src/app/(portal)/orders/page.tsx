import Link from 'next/link';
import { Badge, EmptyState, Notice, PageHeader, Pagination, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney, STATUS_LABEL } from '@/lib/format';
import { orderListQuery } from '@/lib/validation';
import { listOrders } from '@/server/orders';

export const metadata = { title: 'Orders' };
const STATUSES = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'];
const PAYMENTS = ['UNPAID', 'PENDING', 'SUCCESSFUL', 'FAILED', 'REFUNDED'];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('orders:view');
  const sp = await searchParams;
  const parsed = orderListQuery.safeParse(sp);
  const r = await listOrders(parsed.success ? parsed.data : { page: 1 });
  return (
    <>
      <PageHeader title="Orders" description={`${r.total} order(s) match.`} />
      {!parsed.success && <div className="mb-4"><Notice tone="warn">Some filters were invalid and have been ignored.</Notice></div>}
      <form className="mb-4 grid gap-3 rounded-2xl bg-white p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-5" role="search" aria-label="Filter orders">
        <div className="lg:col-span-2">
          <label htmlFor="q" className="fk-label">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Order number, customer name or email" className="fk-input" />
        </div>
        <div>
          <label htmlFor="status" className="fk-label">Order status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ''} className="fk-input">
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="paymentStatus" className="fk-label">Payment status</label>
          <select id="paymentStatus" name="paymentStatus" defaultValue={sp.paymentStatus ?? ''} className="fk-input">
            <option value="">All</option>
            {PAYMENTS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><label htmlFor="from" className="fk-label">From</label><input id="from" type="date" name="from" defaultValue={sp.from ?? ''} className="fk-input" /></div>
          <div><label htmlFor="to" className="fk-label">To</label><input id="to" type="date" name="to" defaultValue={sp.to ?? ''} className="fk-input" /></div>
        </div>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
          <button type="submit" className="fk-btn-primary">Apply filters</button>
          <Link href="/orders" className="fk-btn-secondary">Reset</Link>
        </div>
      </form>
      {r.items.length === 0 ? (
        <EmptyState title="No orders found" />
      ) : (
        <TableWrap caption="Orders">
          <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col" className="text-right">Items</th><th scope="col" className="text-right">Total</th><th scope="col">Placed</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {r.items.map((o) => (
              <tr key={o.id}>
                <td><Link className="fk-link" href={`/orders/${o.id}`}>{o.orderNumber}</Link></td>
                <td className="max-w-[14rem] truncate">{o.customer ? <Link className="fk-link" href={`/customers/${o.customer.id}`}>{[o.customer.firstName, o.customer.lastName].filter(Boolean).join(' ') || o.customer.email}</Link> : 'Guest'}</td>
                <td><Badge value={o.status} /></td>
                <td><Badge value={o.paymentStatus} /></td>
                <td className="text-right tabular-nums">{o._count.items}</td>
                <td className="text-right tabular-nums">{formatMoney(o.total, o.currency)}</td>
                <td className="whitespace-nowrap text-stone-600">{formatDate(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={r.page} pageCount={r.pageCount} basePath="/orders" params={{ q: sp.q, status: sp.status, paymentStatus: sp.paymentStatus, from: sp.from, to: sp.to }} />
    </>
  );
}
