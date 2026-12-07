import Link from 'next/link';
import { notFound } from 'next/navigation';
import OrderStatusForm from '@/components/OrderStatusForm';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { ServiceError } from '@/server/errors';
import { allowedNextStatuses } from '@/server/order-rules';
import { getOrder } from '@/server/orders';

export const metadata = { title: 'Order' };

function Address({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return <p className="text-sm text-stone-500">No address recorded.</p>;
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object');
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="capitalize text-stone-500">{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</dt>
          <dd className="text-stone-800">{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin('orders:view');
  const { id } = await params;
  const o = await getOrder(id).catch((e) => {
    if (e instanceof ServiceError && e.status === 404) notFound();
    throw e;
  });
  const allowed = allowedNextStatuses(o.status, o.paymentStatus);
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/orders" className="fk-link">← Orders</Link></p>
      <PageHeader title={`Order ${o.orderNumber}`} description={`Placed ${formatDate(o.createdAt)} · Updated ${formatDate(o.updatedAt)}`} actions={<><Badge value={o.status} /><Badge value={o.paymentStatus} label={`Payment: ${o.paymentStatus.toLowerCase()}`} /></>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <TableWrap caption="Order items">
            <thead><tr><th scope="col">Item</th><th scope="col" className="text-right">Unit price</th><th scope="col" className="text-right">Qty</th><th scope="col" className="text-right">Line total</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {o.items.map((it) => (
                <tr key={it.id}>
                  <td><Link className="fk-link" href={`/products/${it.productId}`}>{it.productName}</Link>{it.product.sku && <div className="text-xs text-stone-500">SKU {it.product.sku}</div>}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.unitPrice, o.currency)}</td>
                  <td className="text-right tabular-nums">{it.quantity}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.lineTotal, o.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-stone-200 text-sm">
              <tr><td colSpan={3} className="text-right text-stone-600">Subtotal</td><td className="text-right tabular-nums">{formatMoney(o.subtotal, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Shipping</td><td className="text-right tabular-nums">{formatMoney(o.shippingAmount, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Discount</td><td className="text-right tabular-nums">−{formatMoney(o.discountAmount, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right font-semibold">Total</td><td className="text-right font-semibold tabular-nums">{formatMoney(o.total, o.currency)}</td></tr>
            </tfoot>
          </TableWrap>
          <section className="fk-card" aria-labelledby="ship"><h2 id="ship" className="mb-3 text-lg font-semibold text-flicker-indigo">Shipping address</h2><Address value={o.shippingAddress} /></section>
        </div>
        <div className="space-y-6">
          <section className="fk-card space-y-3" aria-labelledby="fulfil">
            <h2 id="fulfil" className="text-lg font-semibold text-flicker-indigo">Fulfilment</h2>
            {can(admin.role, 'orders:update') ? <OrderStatusForm orderId={o.id} allowed={allowed} /> : <p className="text-sm text-stone-600">You can view this order but not change it.</p>}
            <Notice tone="warn">Payment actions (mark paid, refund) are disabled until live payments are approved.</Notice>
          </section>
          <section className="fk-card space-y-2 text-sm" aria-labelledby="cust">
            <h2 id="cust" className="text-lg font-semibold text-flicker-indigo">Customer</h2>
            {o.customer ? (
              <>
                <p><Link className="fk-link" href={`/customers/${o.customer.id}`}>{[o.customer.firstName, o.customer.lastName].filter(Boolean).join(' ') || o.customer.email}</Link></p>
                <p className="text-stone-600">{o.customer.email}</p>
                {o.customer.phone && <p className="text-stone-600">{o.customer.phone}</p>}
              </>
            ) : <p className="text-stone-600">Guest checkout</p>}
          </section>
          <section className="fk-card space-y-1 text-sm" aria-labelledby="pay">
            <h2 id="pay" className="text-lg font-semibold text-flicker-indigo">Payment record</h2>
            <p>Status: <Badge value={o.paymentStatus} /></p>
            <p className="text-stone-600">Reference: {o.paymentReference ?? '—'}</p>
            <p className="text-stone-600">Currency: {o.currency}{o.exchangeRateToNgn ? ` (rate to NGN ${o.exchangeRateToNgn.toString()})` : ''}</p>
          </section>
        </div>
      </div>
    </>
  );
}
