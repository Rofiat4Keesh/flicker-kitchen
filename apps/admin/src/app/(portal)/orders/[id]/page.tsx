import Link from 'next/link';
import { notFound } from 'next/navigation';
import OrderNoteForm from '@/components/OrderNoteForm';
import { CjOrderPanel } from '@/components/CjForms';
import { getCjOrderPanel, SUPPLIER_ORDER_LABEL } from '@/server/cj-orders';
import OrderShipments, { ShippingQuoteForm } from '@/components/OrderShipments';
import OrderStatusForm from '@/components/OrderStatusForm';
import { prisma } from '@flicker/db';
import { countryName } from '@flicker/db/countries';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { ServiceError } from '@/server/errors';
import { allowedNextStatuses } from '@/server/order-rules';
import { dispatchBlockReason } from '@flicker/db/payments';
import { getOrder } from '@/server/orders';
import { listOrderShipments, SHIPMENT_TRANSITIONS } from '@/server/shipments';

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
  const allowed = allowedNextStatuses(o.status, o.paymentStatus, o.paymentTestMode);
  const dispatchBlocked = dispatchBlockReason(o);
  const [shipments, couriers, suppliers, locations, itemSources, payments, cj] = await Promise.all([
    listOrderShipments(o.id),
    prisma.courier.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.supplier.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.dispatchLocation.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.orderItem.findMany({ where: { orderId: o.id }, select: { id: true, product: { select: { supplierId: true, dispatchLocationId: true, hsCode: true, originCountry: true } } } }),
    prisma.paymentTransaction.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
    getCjOrderPanel(o.id),
  ]);
  const sources = new Map(itemSources.map((i) => [i.id, i.product]));
  const shippedQty = new Map<string, number>();
  for (const sh of shipments.filter((x) => x.status !== 'CANCELLED')) for (const it of sh.items) shippedQty.set(it.orderItemId, (shippedQty.get(it.orderItemId) ?? 0) + it.quantity);
  const canEdit = can(admin.role, 'orders:update');
  const international = Boolean(o.shippingCountry && o.shippingCountry !== 'NG');
  const awaitingQuote = ['QUOTE_REQUESTED', 'TO_BE_CONFIRMED', 'STAFF_QUOTED'].includes(o.shippingMethod ?? '') && o.status === 'PENDING' && o.paymentStatus === 'UNPAID';
  const shippingLabel = o.shippingMethod === 'QUOTE_REQUESTED' && Number(o.shippingAmount) === 0 ? 'Quotation requested' : o.shippingMethod === 'TO_BE_CONFIRMED' && Number(o.shippingAmount) === 0 ? 'To be confirmed with customer' : null;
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
                  <td><Link className="fk-link" href={`/products/${it.productId}`}>{it.productName}</Link>{(it.sku ?? it.variant?.sku ?? it.product.sku) && <div className="text-xs text-stone-500">SKU {it.sku ?? it.variant?.sku ?? it.product.sku}</div>}{(it.product.supplierName || it.variant?.supplierSku || it.product.supplierSku) && <div className="text-xs text-stone-500">Supplier: {[it.product.supplierName, it.variant ? it.variant.supplierSku : it.product.supplierSku].filter(Boolean).join(' · ')}</div>}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.unitPrice, o.currency)}</td>
                  <td className="text-right tabular-nums">{it.quantity}</td>
                  <td className="text-right tabular-nums">{formatMoney(it.lineTotal, o.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-stone-200 text-sm">
              <tr><td colSpan={3} className="text-right text-stone-600">Subtotal</td><td className="text-right tabular-nums">{formatMoney(o.subtotal, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Shipping</td><td className="text-right tabular-nums"><span data-testid="order-shipping">{shippingLabel ?? formatMoney(o.shippingAmount, o.currency)}</span>{(o.shippingZoneName || o.shippingChargeableKg || o.deliveryOption === 'EXPRESS' || o.shippingQuotedByName) && <div className="text-xs font-normal text-stone-500">{[o.deliveryOption === 'EXPRESS' ? 'Express' : null, o.shippingZoneName, o.shippingChargeableKg ? `${o.shippingChargeableKg.toString()} kg chargeable` : null, o.shippingEstimate ? `estimate ${o.shippingEstimate}` : null, o.shippingQuotedByName ? `quoted by ${o.shippingQuotedByName}` : null].filter(Boolean).join(' · ')}</div>}</td></tr>
              <tr><td colSpan={3} className="text-right text-stone-600">Discount</td><td className="text-right tabular-nums">−{formatMoney(o.discountAmount, o.currency)}</td></tr>
              <tr><td colSpan={3} className="text-right font-semibold">Total</td><td className="text-right font-semibold tabular-nums">{formatMoney(o.total, o.currency)}</td></tr>
            </tfoot>
          </TableWrap>
          <section className="fk-card" aria-labelledby="ship"><h2 id="ship" className="mb-3 text-lg font-semibold text-flicker-indigo">Delivery address</h2><Address value={o.shippingAddress} />
            {o.customerNote && <p className="mt-3 rounded-xl bg-flicker-cream p-3 text-sm"><span className="font-semibold">Customer note:</span> {o.customerNote}</p>}
            {(o.carrier || o.trackingNumber) && <p className="mt-3 text-sm"><span className="font-semibold">Tracking:</span> {[o.carrier, o.trackingNumber].filter(Boolean).join(' · ')}</p>}
            {international && (
              <div className="mt-3 rounded-xl border border-stone-200 p-3 text-sm" data-testid="customs-info">
                <p className="font-semibold text-flicker-indigo">International: {countryName(o.shippingCountry)}{o.preferredCourier ? ` · customer prefers ${o.preferredCourier}` : ''}</p>
                <p className="mt-1 text-xs text-stone-600">Customs declaration (from the order): {o.items.map((it) => { const p = sources.get(it.id); return `${it.productName} × ${it.quantity}, ${formatMoney(it.lineTotal, o.currency)}${p?.hsCode ? `, HS ${p.hsCode}` : ''}${p?.originCountry ? `, origin ${countryName(p.originCountry)}` : ''}`; }).join('; ')}.</p>
              </div>
            )}
          </section>
          {cj && (
            <section className="fk-card space-y-3" aria-labelledby="cj">
              <h2 id="cj" className="text-lg font-semibold text-flicker-indigo">CJdropshipping supplier order</h2>
              <p className="text-xs text-stone-600">CJ items: {cj.items.map((i) => `${i.name} × ${i.quantity} (${i.sku})`).join('; ')}.</p>
              <CjOrderPanel
                orderId={o.id}
                canApprove={can(admin.role, 'supplierOrders:approve')}
                block={cj.block}
                mode={cj.mode}
                paysSupplier={cj.paysSupplier}
                supplierOrder={cj.supplierOrder ? { status: cj.supplierOrder.status, statusLabel: SUPPLIER_ORDER_LABEL[cj.supplierOrder.status], externalId: cj.supplierOrder.externalId, sandbox: cj.supplierOrder.sandbox, logisticName: cj.supplierOrder.logisticName, trackingNumber: cj.supplierOrder.trackingNumber, lastError: cj.supplierOrder.lastError, attempts: cj.supplierOrder.attempts, approvedByName: cj.supplierOrder.approvedByName, rejectedByName: cj.supplierOrder.rejectedByName, rejectReason: cj.supplierOrder.rejectReason, supplierPaidAt: cj.supplierOrder.supplierPaidAt?.toISOString() ?? null } : null}
              />
            </section>
          )}
          <section className="fk-card space-y-3" aria-labelledby="parcels">
            <h2 id="parcels" className="text-lg font-semibold text-flicker-indigo">Parcels and tracking</h2>
            <OrderShipments
              orderId={o.id}
              canEdit={canEdit && o.status !== 'CANCELLED' && o.status !== 'REFUNDED'}
              couriers={couriers}
              suppliers={suppliers}
              locations={locations}
              items={o.items.map((it) => ({ id: it.id, productName: it.productName, quantity: it.quantity, remaining: it.quantity - (shippedQty.get(it.id) ?? 0), supplierId: sources.get(it.id)?.supplierId ?? null, dispatchLocationId: sources.get(it.id)?.dispatchLocationId ?? null }))}
              shipments={shipments.map((sh) => ({ id: sh.id, sequence: sh.sequence, status: sh.status, supplier: sh.supplier?.name ?? null, location: sh.dispatchLocation?.name ?? null, courierId: sh.courierId, carrierName: sh.carrierName, trackingNumber: sh.trackingNumber, trackingUrl: sh.trackingUrl, packageCount: sh.packageCount, createdByName: sh.createdByName, items: sh.items.map((i) => ({ productName: i.orderItem.productName, quantity: i.quantity })), next: SHIPMENT_TRANSITIONS[sh.status] }))}
            />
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
            <Notice tone="warn">Orders are marked paid only when MPGS confirms the payment to our server (test mode). Manual "mark paid", refunds and live payments are not enabled.</Notice>
          </section>
          {awaitingQuote && canEdit && (
            <section className="fk-card space-y-3" aria-labelledby="quote">
              <h2 id="quote" className="text-lg font-semibold text-flicker-indigo">Delivery quotation</h2>
              <p className="text-sm text-stone-600">{international ? 'International order: get a quote from the courier, then enter the fee.' : o.shippingMethod === 'QUOTE_REQUESTED' ? 'Above the weight bands: enter the quoted fee.' : 'The fee could not be calculated at checkout: confirm it here.'} The customer sees the new total on their order page.</p>
              <ShippingQuoteForm orderId={o.id} current={o.shippingMethod === 'STAFF_QUOTED' ? o.shippingAmount.toString() : null} />
            </section>
          )}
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
            {o.paymentStatus === 'SUCCESSFUL' && o.paymentTestMode && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900" data-testid="test-payment">TEST payment (test mode): no money was received.</p>}
            <p className="text-stone-600">Reference: {o.paymentReference ?? '—'}{o.paymentProvider ? ` · ${o.paymentProvider}` : ''}{o.paidAt ? ` · paid ${formatDate(o.paidAt)}` : ''}</p>
            <p className="text-xs text-stone-500" data-testid="dispatch-rule">{dispatchBlocked ? `Dispatch blocked: ${dispatchBlocked}` : 'Payment verified: parcels may be dispatched.'}</p>
            {payments.length > 0 && <ul className="space-y-1 text-xs text-stone-600" data-testid="payment-attempts">{payments.map((p) => <li key={p.id}>{formatDate(p.createdAt)} · {p.reference} · ₦{(p.amountMinor / 100).toLocaleString('en-NG')} · <Badge value={p.status} />{p.testMode ? ' · test' : ''}{p.gatewayResponse ? ` · ${p.gatewayResponse}` : ''}</li>)}</ul>}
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
