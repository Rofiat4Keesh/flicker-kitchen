import Link from 'next/link';
import { notFound } from 'next/navigation';
import OrderNoteForm from '@/components/OrderNoteForm';
import OrderStatusForm from '@/components/OrderStatusForm';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { ServiceError } from '@/server/errors';
import { allowedNextStatuses } from '@/server/order-rules';
import { getOrder } from '@/server/orders';

export const metadata = { title: 'Order' };

const ADDRESS_LABELS: [string, string][] = [
  ['fullName', 'Recipient'], ['phone', 'Phone'], ['line1', 'Street'], ['line2', 'Apartment / landmark'],
  ['city', 'City / town'], ['state', 'State'], ['postalCode', 'Postal code'], ['country', 'Country'],
];

function Address({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return <p className="text-sm text-stone-500">No address recorded.</p>;
  const a = value as Record<string, unknown>;
  const known = new Set(ADDRESS_LABELS.map(([k]) => k));
  const shown = (v: unknown) => v !== null && v !== undefined && v !== '' && typeof v !== 'object';
  // Known fields in a fixed order, then anything else stored on older orders.
  const entries: [string, unknown][] = [
    ...ADDRESS_LABELS.filter(([k]) => shown(a[k])).map(([k, label]) => [label, a[k]] as [string, unknown]),
    ...Object.entries(a).filter(([k, v]) => !known.has(k) && shown(v)).map(([k, v]) => [k.replace(/([A-Z])/g, ' $1').toLowerCase(), v] as [string, unknown]),
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-stone-500 first-letter:uppercase">{k}</dt>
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
                  <td><Link className="fk-link" href={`/products/${it.productId}`}>{it.productName}</Link>{it.product.sku && <div className="text-xs text-stone-500">SKU {it.product.sku}</div>}{(it.product.supplierName || it.product.supplierSku) && <div className="text-xs text-stone-500">Supplier: {[it.product.supplierName, it.product.supplierSku].filter(Boolean).join(' · ')}</div>}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.unitPrice, o.currency)}</td>
                  <td className="text-right tabular-nums">{it.quantity}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.lineTotal, o.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-stone-200 text-sm">
              <tr><td colSpan={3} className="text-right text-stone-600">Subtotal</td><td className="text-right tabular-nums">{formatMoney(o.subtotal, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Shipping</td><td className="text-right tabular-nums">{o.shippingMethod === 'TO_BE_CONFIRMED' && Number(o.shippingAmount) === 0 ? 'To be confirmed with customer' : formatMoney(o.shippingAmount, o.currency)}{(o.shippingZoneName || o.shippingChargeableKg) && <div className="text-xs font-normal text-stone-500">{[o.shippingZoneName, o.shippingChargeableKg ? `${o.shippingChargeableKg.toString()} kg chargeable` : null, o.shippingEstimate ? `estimate ${o.shippingEstimate}` : null].filter(Boolean).join(' · ')}</div>}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Discount</td><td className="text-right tabular-nums">−{formatMoney(o.discountAmount, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right font-semibold">Total</td><td className="text-right font-semibold tabular-nums">{formatMoney(o.total, o.currency)}</td></tr>
            </tfoot>
          </TableWrap>
          <section className="fk-card" aria-labelledby="ship"><h2 id="ship" className="mb-3 text-lg font-semibold text-flicker-indigo">Delivery address</h2><Address value={o.shippingAddress} />
            {o.customerNote && <p className="mt-3 rounded-xl bg-flicker-cream p-3 text-sm"><span className="font-semibold">Customer note:</span> {o.customerNote}</p>}
            {(o.carrier || o.trackingNumber) && <p className="mt-3 text-sm"><span className="font-semibold">Tracking:</span> {[o.carrier, o.trackingNumber].filter(Boolean).join(' · ')}</p>}
          </section>
          <section className="fk-card space-y-4" aria-labelledby="history">
            <h2 id="history" className="text-lg font-semibold text-flicker-indigo">Activity history</h2>
            {o.events.length === 0 ? <p className="text-sm text-stone-500">No activity recorded.</p> : (
              <ol className="space-y-3 border-l-2 border-flicker-grey pl-4 text-sm">
                {o.events.map((e) => (
                  <li key={e.id}>
                    <p className="text-stone-800">{e.internal && <span className="mr-2 rounded bg-flicker-orange-light px-1.5 py-0.5 text-[11px] font-semibold text-flicker-orange-deep">Internal note</span>}{e.message}</p>
                    <p className="text-xs text-stone-500">{formatDate(e.createdAt)} · {e.actorName ?? e.actor.toLowerCase()}</p>
                  </li>
                ))}
              </ol>
            )}
            <OrderNoteForm orderId={o.id} />
          </section>
          {o.stockMovements.length > 0 && (
            <TableWrap caption="Stock movements for this order">
              <thead><tr><th scope="col">When</th><th scope="col">Product</th><th scope="col">Reason</th><th scope="col" className="text-right">Change</th><th scope="col" className="text-right">Stock after</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {o.stockMovements.map((m) => <tr key={m.id}><td className="whitespace-nowrap">{formatDate(m.createdAt)}</td><td>{m.product.name}</td><td>{m.reason === 'ORDER_PLACED' ? 'Order placed' : m.reason === 'ORDER_CANCELLED' ? 'Order cancelled' : m.reason}</td><td className="text-right tabular-nums">{m.change > 0 ? `+${m.change}` : m.change}</td><td className="text-right tabular-nums">{m.quantityAfter}</td></tr>)}
              </tbody>
            </TableWrap>
          )}
        </div>
        <div className="space-y-6">
          <section className="fk-card space-y-3" aria-labelledby="fulfil">
            <h2 id="fulfil" className="text-lg font-semibold text-flicker-indigo">Fulfilment</h2>
            {can(admin.role, 'orders:update') ? <OrderStatusForm orderId={o.id} allowed={allowed} /> : <p className="text-sm text-stone-600">You can view this order but not change it.</p>}
            <Notice tone="warn">Payment actions (mark paid, refund) are disabled until live payments are approved.</Notice>
          </section>
          <section className="fk-card space-y-2 text-sm" aria-labelledby="cust">
            <h2 id="cust" className="text-lg font-semibold text-flicker-indigo">Customer</h2>
            {o.contactName && <p className="font-medium">{o.contactName}</p>}
            {o.contactEmail && <p><a className="fk-link" href={`mailto:${o.contactEmail}`}>{o.contactEmail}</a></p>}
            {o.contactPhone && <p><a className="fk-link" href={`tel:${o.contactPhone.replace(/[^+0-9]/g, '')}`}>{o.contactPhone}</a></p>}
            {o.customer ? (
              <p className="text-stone-600">{o.customer.registered ? 'Registered customer' : 'Guest customer'} · <Link className="fk-link" href={`/customers/${o.customer.id}`}>View profile</Link></p>
            ) : <p className="text-stone-600">Guest checkout</p>}
          </section>
          <section className="fk-card space-y-1 text-sm" aria-labelledby="pay">
            <h2 id="pay" className="text-lg font-semibold text-flicker-indigo">Payment record</h2>
            <p>Status: <Badge value={o.paymentStatus} /></p>
            <p className="text-stone-600">Reference: {o.paymentReference ?? '—'}</p>
            <p className="text-stone-600">Currency: {o.currency}{o.exchangeRateToNgn ? ` (rate to NGN ${o.exchangeRateToNgn.toString()})` : ''}</p>
            {o.usdRateAtOrder && <p className="text-stone-600">USD rate at order: ₦{o.usdRateAtOrder.toString()} per $1{o.exchangeRateSource ? ` (${o.exchangeRateSource}` : ''}{o.exchangeRateObservedAt ? `, ${formatDate(o.exchangeRateObservedAt, false)})` : o.exchangeRateSource ? ')' : ''}</p>}
            {o.displayCurrency && <p className="text-stone-600">Customer viewed prices in: {o.displayCurrency}</p>}
            {o.exchangeRatesAtOrder && typeof o.exchangeRatesAtOrder === 'object' && (
              <p className="text-stone-600">Rates at order: {Object.entries(o.exchangeRatesAtOrder as Record<string, { ngnPer: number; kind: string }>).map(([c, r]) => `1 ${c} = ₦${r.ngnPer} (${r.kind === 'AUTOMATIC' ? 'automatic' : 'manual'})`).join('; ')}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
