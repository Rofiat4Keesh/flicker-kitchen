import { CURRENCY_META } from '@flicker/db/currency';
import Image from 'next/image';
import Link from 'next/link';
import type { OrderView as Order } from '@/lib/orders';
import { formatPrice } from '@/lib/products';
import PayButton from './PayButton';

const STATUS: Record<string, { label: string; help: string }> = {
  PENDING: { label: 'Pending payment', help: 'We have your order. It is unpaid and nothing has been charged. Our team will contact you to confirm availability, the delivery fee and how to pay.' },
  PAID: { label: 'Payment confirmed', help: 'Your payment has been verified. We are preparing your order.' },
  PROCESSING: { label: 'Being prepared', help: 'Your order is being prepared for dispatch.' },
  SHIPPED: { label: 'On its way', help: 'Your order has been handed to the delivery partner.' },
  DELIVERED: { label: 'Delivered', help: 'Your order has been delivered.' },
  CANCELLED: { label: 'Cancelled', help: 'This order has been cancelled.' },
  REFUNDED: { label: 'Refunded', help: 'This order has been refunded.' },
};
const PAYMENT: Record<string, string> = { UNPAID: 'Not yet paid (nothing has been charged)', PENDING: 'Payment being verified', SUCCESSFUL: 'Paid', FAILED: 'Payment failed', REFUNDED: 'Refunded' };
const SHIPMENT: Record<string, string> = { PENDING: 'Being prepared', PACKED: 'Packed', SHIPPED: 'On its way', DELIVERED: 'Delivered', RETURNED: 'Returned' };
const STEPS = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

const date = (iso: string) => new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(new Date(iso));

export default function OrderView({ order, email }: { order: Order; email?: string }) {
  const s = STATUS[order.status] ?? { label: order.status, help: '' };
  const step = STEPS.indexOf(order.status);
  const a = order.shippingAddress;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="st">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">Status</p>
          <h2 id="st" className="mt-1 text-2xl font-bold text-flicker-indigo" data-testid="order-status">{s.label}</h2>
          <p className="mt-1 text-sm text-stone-600">{s.help}</p>
          {step >= 0 && (
            <ol className="mt-5 grid grid-cols-5 gap-1" aria-label="Order progress">
              {STEPS.map((k, i) => <li key={k} className="text-center text-[11px] text-stone-600"><span className={`mb-1 block h-1.5 rounded-full ${i <= step ? 'bg-flicker-orange' : 'bg-flicker-grey'}`} aria-hidden />{STATUS[k].label}</li>)}
            </ol>
          )}
          {order.trackingNumber && order.shipments.length === 0 && <p className="mt-4 text-sm"><span className="font-semibold">Tracking:</span> {order.carrier ? `${order.carrier} · ` : ''}{order.trackingNumber}</p>}
        </section>
        {order.shipments.length > 0 && (
          <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="sh" data-testid="order-shipments">
            <h2 id="sh" className="text-lg font-bold text-flicker-indigo">{order.shipments.length > 1 ? `Shipments (${order.shipments.length})` : 'Shipment'}</h2>
            {order.shipments.length > 1 && <p className="mt-1 text-sm text-stone-600">Your order is being sent in more than one parcel. You pay the delivery fee once.</p>}
            <ul className="mt-3 space-y-3">
              {order.shipments.map((sh) => (
                <li key={sh.id} className="rounded-xl border border-stone-200 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-flicker-indigo">Parcel {sh.sequence}{sh.packageCount > 1 ? ` · ${sh.packageCount} packages` : ''}</p><span className="rounded-full bg-flicker-cream px-2.5 py-0.5 text-xs font-semibold text-flicker-indigo">{SHIPMENT[sh.status] ?? sh.status}</span></div>
                  <p className="mt-1 text-stone-600">{sh.items.map((i) => `${i.productName} × ${i.quantity}`).join(', ')}</p>
                  {(sh.carrier || sh.trackingNumber) && <p className="mt-1">{sh.carrier}{sh.carrier && sh.trackingNumber ? ' · ' : ''}{sh.trackingNumber && (sh.trackingUrl ? <a href={sh.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-flicker-indigo underline">Track {sh.trackingNumber}</a> : <span className="font-medium">Tracking {sh.trackingNumber}</span>)}</p>}
                  {sh.deliveredAt ? <p className="text-xs text-stone-500">Delivered {date(sh.deliveredAt)}</p> : sh.shippedAt ? <p className="text-xs text-stone-500">Shipped {date(sh.shippedAt)}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="it">
          <h2 id="it" className="text-lg font-bold text-flicker-indigo">Items</h2>
          <ul className="mt-3 divide-y divide-stone-100">
            {order.items.map((i) => (
              <li key={i.id} className="flex items-center gap-4 py-3 text-sm">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-flicker-grey">{i.image && <Image src={i.image} alt={i.imageAlt} fill sizes="64px" className="object-cover" />}</div>
                <div className="flex-1">{i.slug ? <Link href={`/products/${i.slug}`} className="font-medium text-stone-900 hover:underline">{i.productName}</Link> : <span className="font-medium">{i.productName}</span>}<p className="text-stone-500">{formatPrice(i.unitPrice, order.currency)} × {i.quantity}</p></div>
                <p className="font-semibold">{formatPrice(i.lineTotal, order.currency)}</p>
              </li>
            ))}
          </ul>
        </section>
        {order.events.length > 0 && (
          <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="hi">
            <h2 id="hi" className="text-lg font-bold text-flicker-indigo">History</h2>
            <ol className="mt-3 space-y-3 border-l-2 border-flicker-grey pl-4 text-sm">
              {order.events.map((e) => <li key={e.id}><p className="text-stone-800">{e.message}</p><p className="text-xs text-stone-500">{date(e.createdAt)}</p></li>)}
            </ol>
          </section>
        )}
      </div>
      <aside className="h-fit space-y-5 rounded-2xl bg-white p-6 text-sm shadow-soft">
        <div><p className="text-xs uppercase tracking-wider text-stone-500">Order number</p><p className="text-lg font-bold text-flicker-indigo" data-testid="order-number">{order.orderNumber}</p><p className="text-stone-500">Placed {date(order.createdAt)}</p></div>
        <dl className="space-y-2 border-t border-stone-100 pt-4">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatPrice(order.subtotal, order.currency)}</dd></div>
          {order.discountAmount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatPrice(order.discountAmount, order.currency)}</dd></div>}
          <div className="flex justify-between"><dt>Delivery</dt><dd data-testid="order-delivery-fee">{order.shippingMethod === 'QUOTE_REQUESTED' && order.shippingAmount === 0 ? 'Quotation requested' : order.shippingMethod === 'TO_BE_CONFIRMED' && order.shippingAmount === 0 ? 'To be confirmed' : formatPrice(order.shippingAmount, order.currency)}</dd></div>
          {order.deliveryOption === 'EXPRESS' && <div className="text-xs text-stone-500">Express delivery</div>}
          {(order.shippingZoneName || order.shippingEstimate) && <div className="text-xs text-stone-500" data-testid="order-shipping-estimate">{order.shippingZoneName}{order.shippingEstimate ? ` · Estimated delivery: ${order.shippingEstimate}` : ''}</div>}
          <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold text-flicker-indigo"><dt>Total</dt><dd data-testid="order-total">{formatPrice(order.total, order.currency)}</dd></div>
        </dl>
        <p className="text-xs leading-5 text-stone-500" data-testid="order-currency">
          Amounts are in {CURRENCY_META[order.currency].name}{order.currency === 'NGN' ? ' (₦)' : ''}, the currency of your order, as recorded when you placed it.
          {order.displayRate && order.displayCurrency !== order.currency && <> For reference, the rate then was 1 {order.displayRate.currency} = ₦{order.displayRate.ngnPer.toLocaleString('en-NG', { maximumFractionDigits: 2 })} ({order.displayRate.source}, {new Date(order.displayRate.observedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}).</>}
        </p>
        <div className="border-t border-stone-100 pt-4" data-testid="order-payment"><p className="font-semibold text-flicker-indigo">Payment</p><p className="text-stone-600">{PAYMENT[order.paymentStatus] ?? order.paymentStatus}{order.paymentStatus === 'SUCCESSFUL' && order.payment.testMode ? ' (test mode: no money was taken)' : ''}</p>
          {order.payment.available && <PayButton orderNumber={order.orderNumber} email={email} total={formatPrice(order.total, order.currency)} />}
          {order.payment.note && <p className="mt-2 text-xs leading-5 text-stone-500">{order.payment.note}</p>}
        </div>
        <div className="border-t border-stone-100 pt-4"><p className="font-semibold text-flicker-indigo">Delivery to</p><p className="leading-6 text-stone-600">{a.fullName}<br />{a.phone}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}{a.state ? `, ${a.state}` : ''}{a.postalCode ? ` ${a.postalCode}` : ''}, {a.country ?? 'Nigeria'}</p></div>
        {order.international && <div className="border-t border-stone-100 pt-4 text-xs leading-5 text-stone-600"><p className="font-semibold text-flicker-indigo">Customs</p>Import duties, taxes and customs fees set by the destination country are not included and are payable by the recipient.</div>}
        {order.customerNote && <div className="border-t border-stone-100 pt-4"><p className="font-semibold text-flicker-indigo">Your note</p><p className="text-stone-600">{order.customerNote}</p></div>}
        <div className="border-t border-stone-100 pt-4 text-stone-600">Questions? Call <a href="tel:+2349071291351" className="font-semibold text-flicker-indigo">+234 907 129 1351</a> or email <a href="mailto:contact@flickerkitchensyn.com" className="font-semibold text-flicker-indigo">contact@flickerkitchensyn.com</a> with your order number.</div>
      </aside>
    </div>
  );
}
