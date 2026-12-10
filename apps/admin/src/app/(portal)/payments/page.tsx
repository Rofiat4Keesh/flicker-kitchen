import Link from 'next/link';
import { Badge, EmptyState, Notice, PageHeader, Pagination, StatCard, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney, STATUS_LABEL } from '@/lib/format';
import { gatewayStatus, listPayments, PAYMENT_STATUSES } from '@/server/operations';
import { toMajor } from '@flicker/db/payments';

export const metadata = { title: 'Payments' };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('payments:view');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await listPayments({ status: sp.status, page });
  const gw = gatewayStatus();
  return (
    <>
      <PageHeader title="Payments" description="Every card payment attempt made through MPGS Hosted Checkout. An order is marked paid only after the server retrieves the order from MPGS and finds it captured for the exact amount." />
      <div className="mb-6 space-y-3">
        <Notice tone={gw.enabled ? 'info' : 'warn'}><span data-testid="payments-gateway">MPGS ({gw.live ? 'live' : 'test mode'}): {gw.text}</span></Notice>
        <Notice tone="warn">Live payments are disabled. Refunds are made in the bank&apos;s MPGS merchant portal; the Admin Portal never moves money.</Notice>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {PAYMENT_STATUSES.map((s) => <StatCard key={s} label={STATUS_LABEL[s] ?? s} value={data.counts[s] ?? 0} href={`/payments?status=${s}`} tone={s === 'FAILED' && (data.counts[s] ?? 0) > 0 ? 'warn' : 'default'} />)}
      </div>
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link className={!data.status ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} href="/payments">All</Link>
        {PAYMENT_STATUSES.map((s) => <Link key={s} className={data.status === s ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} href={`/payments?status=${s}`}>{STATUS_LABEL[s] ?? s}</Link>)}
      </nav>
      {data.items.length === 0 ? <EmptyState title="No payment attempts yet">Attempts appear here when a customer presses &ldquo;Pay now&rdquo; on an order.</EmptyState> : (
        <TableWrap caption="Payment attempts">
          <thead><tr><th scope="col">Started</th><th scope="col">Order</th><th scope="col">Reference</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Gateway result</th><th scope="col">Verified</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {data.items.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-stone-600">{formatDate(p.createdAt)}</td>
                <td><Link className="fk-link" href={`/orders/${p.order.id}`}>{p.order.orderNumber}</Link></td>
                <td className="font-mono text-xs">{p.reference}</td>
                <td className="tabular-nums">{formatMoney(toMajor(p.amountMinor), p.currency)}</td>
                <td className="whitespace-nowrap"><Badge value={p.status} />{p.testMode && <span className="ml-1 text-xs text-stone-500">test</span>}</td>
                <td className="text-stone-600">{p.gatewayResponse ?? '—'}{p.channel ? ` · ${p.channel}` : ''}</td>
                <td className="whitespace-nowrap text-stone-600">{formatDate(p.verifiedAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={data.page} pageCount={data.pageCount} basePath="/payments" params={{ status: data.status ?? undefined }} />
    </>
  );
}
