import Link from 'next/link';
import { EmptyState, PageHeader, StatCard, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { BASE_PATH } from '@/lib/config';
import { formatMoney, STATUS_LABEL } from '@/lib/format';
import { getSalesReport, lagosDay, parseRange } from '@/server/reports';
import type { CurrencyCode } from '@flicker/db/currency';

export const metadata = { title: 'Reports' };

const sum = (rows: { currency: CurrencyCode; total: number }[]) => (rows.length ? rows.map((r) => formatMoney(r.total, r.currency, { whole: true })).join(' + ') : formatMoney(0, 'NGN', { whole: true }));

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('reports:view');
  const range = parseRange(await searchParams);
  const r = await getSalesReport(range);
  const placed = r.placed.reduce((n, x) => n + x.count, 0);
  const paid = r.paid.reduce((n, x) => n + x.count, 0);
  const today = lagosDay(new Date());
  const preset = (days: number) => `/reports?from=${lagosDay(new Date(Date.now() - (days - 1) * 86400_000))}&to=${today}`;
  const qs = new URLSearchParams({ from: range.from, to: range.to }).toString();
  return (
    <>
      <PageHeader
        title="Reports"
        description="Sales from real orders in the shared database (Lagos days). Amounts stay in the currency the customer paid in; they are never converted."
        actions={<a className="fk-btn-secondary" href={`${BASE_PATH}/api/reports/export?${qs}`} data-testid="report-csv">Download CSV</a>}
      />
      <form method="get" className="fk-card mb-6 flex flex-wrap items-end gap-3" aria-label="Report period">
        <div><label htmlFor="from" className="fk-label">From</label><input id="from" name="from" type="date" max={today} defaultValue={range.from} className="fk-input" /></div>
        <div><label htmlFor="to" className="fk-label">To</label><input id="to" name="to" type="date" max={today} defaultValue={range.to} className="fk-input" /></div>
        <button className="fk-btn-primary" type="submit">Show</button>
        <nav aria-label="Quick periods" className="flex flex-wrap gap-1 text-sm">
          {[7, 30, 90, 365].map((d) => <Link key={d} className="fk-btn-secondary py-1.5" href={preset(d)}>Last {d} days</Link>)}
        </nav>
      </form>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Orders placed" value={placed} />
        <StatCard label="Value placed" value={sum(r.placed)} />
        <StatCard label="Paid orders" value={paid} />
        <StatCard label="Value paid" value={sum(r.paid)} />
      </div>
      <p className="mb-6 text-sm text-stone-600">
        Placed excludes cancelled orders and includes unpaid ones. Delivery fees charged: {sum(r.shippingCharged)}. Cancelled: {r.byStatus.CANCELLED ?? 0}. Refunded: {r.byStatus.REFUNDED ?? 0}.
      </p>
      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="by-day">
          <h2 id="by-day" className="mb-2 text-lg font-semibold text-flicker-indigo">By day</h2>
          {r.daily.length === 0 ? <EmptyState title="No orders in this period" /> : (
            <TableWrap caption="Orders by day">
              <thead><tr><th scope="col">Day</th><th scope="col">Orders</th><th scope="col">Value</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{r.daily.map((d) => <tr key={d.day + d.currency}><td>{d.day}</td><td className="tabular-nums">{d.orders}</td><td className="tabular-nums">{formatMoney(d.total, d.currency, { whole: true })}</td></tr>)}</tbody>
            </TableWrap>
          )}
        </section>
        <section aria-labelledby="by-status" className="space-y-6">
          <div>
            <h2 id="by-status" className="mb-2 text-lg font-semibold text-flicker-indigo">Order and payment status</h2>
            <TableWrap caption="Orders by status">
              <thead><tr><th scope="col">Status</th><th scope="col">Orders</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {Object.entries(r.byStatus).map(([k, v]) => <tr key={k}><td>{STATUS_LABEL[k] ?? k}</td><td className="tabular-nums">{v}</td></tr>)}
                {Object.entries(r.byPayment).map(([k, v]) => <tr key={`p-${k}`}><td>Payment: {STATUS_LABEL[k] ?? k}</td><td className="tabular-nums">{v}</td></tr>)}
                {Object.keys(r.byStatus).length === 0 && <tr><td colSpan={2} className="text-stone-500">No orders in this period.</td></tr>}
              </tbody>
            </TableWrap>
          </div>
          <div>
            <h2 className="mb-2 text-lg font-semibold text-flicker-indigo">Delivery destinations</h2>
            <TableWrap caption="Orders by delivery state or country">
              <thead><tr><th scope="col">State / country</th><th scope="col">Orders</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {r.regions.map((x) => <tr key={x.label}><td>{x.label}</td><td className="tabular-nums">{x.orders}</td></tr>)}
                {r.regions.length === 0 && <tr><td colSpan={2} className="text-stone-500">No orders in this period.</td></tr>}
              </tbody>
            </TableWrap>
          </div>
        </section>
        <section aria-labelledby="by-category">
          <h2 id="by-category" className="mb-2 text-lg font-semibold text-flicker-indigo">By category</h2>
          <TableWrap caption="Sales by category">
            <thead><tr><th scope="col">Category</th><th scope="col">Units</th><th scope="col">Value</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {r.categories.map((c) => <tr key={c.category + c.currency}><td>{c.category}</td><td className="tabular-nums">{c.units}</td><td className="tabular-nums">{formatMoney(c.total, c.currency, { whole: true })}</td></tr>)}
              {r.categories.length === 0 && <tr><td colSpan={3} className="text-stone-500">No sales in this period.</td></tr>}
            </tbody>
          </TableWrap>
        </section>
        <section aria-labelledby="top-products">
          <h2 id="top-products" className="mb-2 text-lg font-semibold text-flicker-indigo">Top products</h2>
          <TableWrap caption="Top products by units">
            <thead><tr><th scope="col">Product</th><th scope="col">Units</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {r.topProducts.map((p) => <tr key={p.productId}><td><Link className="fk-link" href={`/products/${p.productId}`}>{p.name}</Link></td><td className="tabular-nums">{p.units}</td></tr>)}
              {r.topProducts.length === 0 && <tr><td colSpan={2} className="text-stone-500">No sales in this period.</td></tr>}
            </tbody>
          </TableWrap>
        </section>
      </div>
    </>
  );
}
