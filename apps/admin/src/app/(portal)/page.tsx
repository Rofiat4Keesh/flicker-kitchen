import Link from 'next/link';
import { Badge, EmptyState, Notice, PageHeader, StatCard, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney, STATUS_LABEL } from '@/lib/format';
import { getAnalytics, getDashboard, ORDER_STATUSES } from '@/server/dashboard';
import { can } from '@/lib/auth/permissions';
import ShopConnectionCheck from '@/components/ShopConnectionCheck';
import { catalogueSnapshot } from '@flicker/db/health';

export const metadata = { title: 'Dashboard' };

const PERIODS = [7, 30, 90] as const;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin('dashboard:view');
  const sp = await searchParams;
  const days = PERIODS.find((p) => String(p) === sp.days) ?? 30;
  const showSales = can(admin.role, 'orders:view');
  const [d, a, shop] = await Promise.all([getDashboard(), showSales ? getAnalytics(days) : null, catalogueSnapshot()]);
  const sum = (rows: { currency: import('@flicker/db/currency').CurrencyCode; total: number }[]) => (rows.length ? rows.map((r) => formatMoney(r.total, r.currency, { whole: true })).join(' + ') : formatMoney(0, 'NGN', { whole: true }));
  const placedCount = a ? a.placed.reduce((n, r) => n + r.count, 0) : 0;
  const avg = a && a.placed.length === 1 && a.placed[0].count ? formatMoney(a.placed[0].total / a.placed[0].count, a.placed[0].currency, { whole: true }) : '—';
  return (
    <>
      <PageHeader title={`Welcome, ${admin.name.split(' ')[0]}`} description="Live figures from the shared Flicker Kitchen database." />
      <div className="mb-6">
        <Notice tone="warn">Live payments are disabled. Orders cannot be marked as paid or refunded from the Admin Portal.</Notice>
      </div>
      {shop.activeProducts === 0 && (
        <section className="fk-card mb-6 space-y-2" aria-labelledby="shop-empty" data-testid="shop-empty-notice">
          <h2 id="shop-empty" className="text-base font-semibold text-flicker-indigo">The shop shows &ldquo;New products are coming soon&rdquo;</h2>
          <p className="text-sm text-stone-700">
            {shop.totalProducts === 0
              ? 'There are no products yet. '
              : `None of the ${shop.totalProducts} product${shop.totalProducts === 1 ? ' is' : 's are'} Active, and only Active products appear in the shop. `}
            {can(admin.role, 'products:manage') && <Link className="fk-link" href={shop.totalProducts === 0 ? '/products/new' : '/products'}>{shop.totalProducts === 0 ? 'Add a product' : 'Publish products'}</Link>}
          </p>
          <ShopConnectionCheck admin={shop} />
        </section>
      )}

      {a && (
        <section aria-labelledby="sales" className="mb-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="sales" className="text-sm font-semibold uppercase tracking-[.14em] text-stone-500">Sales, last {a.days} days</h2>
            <nav aria-label="Period" className="flex gap-1 text-sm">{PERIODS.map((p) => <Link key={p} href={`/?days=${p}`} aria-current={p === days ? 'page' : undefined} className={p === days ? 'fk-btn-primary py-1' : 'fk-btn-secondary py-1'}>{p} days</Link>)}</nav>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            <StatCard label="Orders placed" value={placedCount} />
            <StatCard label="Value placed (unpaid included)" value={sum(a.placed)} />
            <StatCard label="Average order" value={avg} />
            <StatCard label="Paid revenue" value={sum(a.paid)} />
          </div>
          <p className="mt-2 text-xs text-stone-500">Excludes {a.cancelled} cancelled order{a.cancelled === 1 ? '' : 's'}. Paid revenue counts only orders with a confirmed payment; online payment is not enabled yet. Delivery fees agreed later are not included.</p>
          <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-5 [&>*]:min-w-0">
            <div className="xl:col-span-3">
              <h3 className="mb-2 font-semibold text-flicker-indigo">Top products</h3>
              {a.topProducts.length === 0 ? <EmptyState title="No orders in this period" /> : (
                <TableWrap caption="Top products by units ordered">
                  <thead><tr><th scope="col">Product</th><th scope="col" className="text-right">Units</th><th scope="col" className="text-right">Value</th></tr></thead>
                  <tbody className="divide-y divide-stone-100">{a.topProducts.map((t) => <tr key={t.productId}><td>{can(admin.role, 'products:manage') ? <Link className="fk-link" href={`/products/${t.productId}`}>{t.name}</Link> : t.name}</td><td className="text-right tabular-nums">{t.units}</td><td className="text-right tabular-nums">{formatMoney(t.value, a.placed[0]?.currency ?? 'NGN')}</td></tr>)}</tbody>
                </TableWrap>
              )}
            </div>
            <div className="space-y-4 xl:col-span-2">
              <div className="grid grid-cols-2 gap-3">
                <StatCard label="New customers" value={a.newCustomers} href="/customers" />
                <StatCard label="Registered accounts" value={a.registered} href="/customers" />
              </div>
              {can(admin.role, 'reviews:moderate') && <StatCard label="Reviews waiting" value={a.pendingReviews} href="/reviews" tone={a.pendingReviews ? 'warn' : 'default'} />}
              {a.weekly.length > 0 && (
                <TableWrap caption="Orders by week">
                  <thead><tr><th scope="col">Week starting</th><th scope="col" className="text-right">Orders</th></tr></thead>
                  <tbody className="divide-y divide-stone-100">{a.weekly.map((w) => <tr key={String(w.week)}><td>{formatDate(w.week, false)}</td><td className="text-right tabular-nums">{w.orders}</td></tr>)}</tbody>
                </TableWrap>
              )}
            </div>
          </div>
        </section>
      )}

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

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-5 [&>*]:min-w-0">
        <section className="xl:col-span-3" aria-labelledby="recent-orders">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent-orders" className="text-lg font-semibold text-flicker-indigo">Recent orders</h2>
            <Link href="/orders" className="fk-link text-sm">All orders →</Link>
          </div>
          {d.recentOrders.length === 0 ? (
            <EmptyState title="No orders yet">Orders placed on the website appear here.</EmptyState>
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
