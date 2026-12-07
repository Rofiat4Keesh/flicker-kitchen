import Link from 'next/link';
import { Badge, EmptyState, Notice, PageHeader, StatCard, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney, STATUS_LABEL } from '@/lib/format';
import { getDashboard, ORDER_STATUSES } from '@/server/dashboard';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const admin = await requireAdmin('dashboard:view');
  const d = await getDashboard();
  return (
    <>
      <PageHeader title={`Welcome, ${admin.name.split(' ')[0]}`} description="Live figures from the shared Flicker Kitchen database." />
      <div className="mb-6">
        <Notice tone="warn">Live payments are disabled. Orders cannot be marked as paid or refunded from the Admin Portal.</Notice>
      </div>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-[.14em] text-stone-500">Orders by status</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {ORDER_STATUSES.map((s) => (
          <StatCard key={s} label={STATUS_LABEL[s]} value={d.orderCounts[s]} href={`/orders?status=${s}`} />
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active products" value={d.productCounts.ACTIVE} href="/products?status=ACTIVE" />
        <StatCard label="Draft products" value={d.productCounts.DRAFT} href="/products?status=DRAFT" />
        <StatCard label={`Low stock (≤ ${d.threshold})`} value={d.lowStockCount} href="/inventory?lowStock=1" tone={d.lowStockCount > 0 ? 'warn' : 'default'} />
        <StatCard label="Customers" value={d.customerCount} href="/customers" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-5">
        <section className="xl:col-span-3" aria-labelledby="recent-orders">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent-orders" className="text-lg font-semibold text-flicker-indigo">Recent orders</h2>
            <Link href="/orders" className="fk-link text-sm">All orders →</Link>
          </div>
          {d.recentOrders.length === 0 ? (
            <EmptyState title="No orders yet">Orders will appear here once checkout is live.</EmptyState>
          ) : (
            <TableWrap caption="Recent orders">
              <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Status</th><th scope="col" className="text-right">Total</th><th scope="col">Placed</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {d.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td><Link className="fk-link" href={`/orders/${o.id}`}>{o.orderNumber}</Link></td>
                    <td className="max-w-[12rem] truncate">{o.customer ? [o.customer.firstName, o.customer.lastName].filter(Boolean).join(' ') || o.customer.email : 'Guest'}</td>
                    <td><Badge value={o.status} /></td>
                    <td className="text-right tabular-nums">{formatMoney(o.total, o.currency)}</td>
                    <td className="whitespace-nowrap text-stone-600">{formatDate(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </section>
        <section className="xl:col-span-2" aria-labelledby="low-stock">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="low-stock" className="text-lg font-semibold text-flicker-indigo">Low stock</h2>
            <Link href="/inventory?lowStock=1" className="fk-link text-sm">Inventory →</Link>
          </div>
          {d.lowStock.length === 0 ? (
            <EmptyState title="Stock levels look healthy" />
          ) : (
            <TableWrap caption="Low stock products">
              <thead><tr><th scope="col">Product</th><th scope="col" className="text-right">Stock</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {d.lowStock.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="fk-link" href={`/products/${p.id}`}>{p.name}</Link> <span className="ml-1"><Badge value={p.status} /></span></td>
                    <td className={`text-right font-semibold tabular-nums ${p.stockQuantity === 0 ? 'text-[#9a4528]' : 'text-stone-800'}`}>{p.stockQuantity}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </section>
      </div>
    </>
  );
}
