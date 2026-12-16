'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api-client';
import { formatPrice } from '@/lib/products';
import { CurrencyNote, Price, useCurrency } from './CurrencyProvider';
import AddressFields, { emptyAddress, type AddressValue, type CountryOption } from './AddressFields';
import { useCart } from './CartProvider';
import { btnPrimary, Field, FormMessage } from './Field';
import { useQuote } from './useQuote';
import { useTurnstile } from './Turnstile';

type Saved = AddressValue & { id: string; label: string | null; isDefault: boolean };
type Me = { email: string; firstName: string | null; lastName: string | null; phone: string | null } | null;

export default function CheckoutForm({ me, addresses, countries, couriers, customsNote }: { me: Me; addresses: Saved[]; countries: CountryOption[]; couriers: string[]; customsNote: string }) {
  const { items, ready, clear } = useCart();
  const { quote, loading } = useQuote(items, ready);
  const def = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [contact, setContact] = useState({ email: me?.email ?? '', firstName: me?.firstName ?? '', lastName: me?.lastName ?? '', phone: me?.phone ?? '' });
  const [addr, setAddr] = useState<AddressValue>(def ? { ...emptyAddress, ...def, line2: def.line2 ?? '', postalCode: def.postalCode ?? '' } : emptyAddress);
  const [saveAddress, setSaveAddress] = useState(Boolean(me) && addresses.length === 0);
  const [note, setNote] = useState('');
  const [option, setOption] = useState<'STANDARD' | 'EXPRESS'>('STANDARD');
  const [courier, setCourier] = useState('');
  const [accept, setAccept] = useState(false);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const { display } = useCurrency();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ts = useTurnstile('checkout');
  // One key per checkout page view: retries and double clicks return the same order.
  const idempotencyKey = useMemo(() => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`), []);

  // Delivery fee and estimate for the chosen state (calculated on the server; recalculated at order time).
  type Ship = { status: 'QUOTED' | 'TO_BE_CONFIRMED'; reason?: string; fee?: number; option: 'STANDARD' | 'EXPRESS'; international: boolean; countryName: string; zoneName: string | null; estimate: string | null; message: string | null; express: { available: boolean; fee: number | null; estimate: string | null } };
  const [ship, setShip] = useState<Ship | null>(null);
  const [shipLoading, setShipLoading] = useState(false);
  const itemsKey = JSON.stringify(items);
  useEffect(() => {
    const international = (addr.country || 'NG') !== 'NG';
    if (!ready || (!international && !addr.state) || items.length === 0) { setShip(null); return; }
    let cancelled = false;
    setShipLoading(true);
    fetch('/api/shipping/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country: addr.country || 'NG', state: addr.state, option, items }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => { if (!cancelled) setShip(b?.data ?? null); })
      .catch(() => { if (!cancelled) setShip(null); })
      .finally(() => { if (!cancelled) setShipLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addr.state, addr.country, option, itemsKey, ready]);

  useEffect(() => {
    if (!addr.fullName && (contact.firstName || contact.lastName)) setAddr((a) => ({ ...a, fullName: `${contact.firstName} ${contact.lastName}`.trim() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready || (loading && !quote)) return <p className="text-sm text-stone-600">Loading your cart…</p>;
  const lines = quote?.lines ?? [];
  if (!lines.length) return <div className="rounded-2xl bg-white p-8 text-center shadow-soft"><p className="font-semibold text-flicker-indigo">Your cart is empty.</p><Link href="/shop" className={`${btnPrimary} mt-5`}>Continue shopping</Link></div>;
  const currency = lines[0].currency;
  const subtotal = quote?.subtotals[currency] ?? 0;
  const unavailable = lines.filter((l) => !l.available);
  const deliveryFee = ship?.status === 'QUOTED' && currency === 'NGN' ? ship.fee ?? 0 : null;
  const international = (addr.country || 'NG') !== 'NG';
  const quoteRequested = ship?.status === 'TO_BE_CONFIRMED' && (ship.reason === 'INTERNATIONAL' || ship.reason === 'OVERSIZE');
  const pendingLabel = quoteRequested ? 'Quotation requested' : 'To be confirmed';
  const total = subtotal + (deliveryFee ?? 0);

  return (
    <form noValidate className="grid gap-8 lg:grid-cols-[1fr_380px]" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      const res = await api<{ orderNumber: string; guestToken: string | null }>('/api/checkout', {
        json: {
          idempotencyKey, displayCurrency: display, ...contact, note: note || undefined, saveAddress, acceptTerms: accept,
          address: { ...addr, fullName: addr.fullName.trim() || `${contact.firstName} ${contact.lastName}`.trim(), line2: addr.line2 || undefined, postalCode: addr.postalCode || undefined, country: addr.country || 'NG' },
          deliveryOption: ship?.option ?? 'STANDARD', preferredCourier: international && courier ? courier : undefined,
          items: items.map((i) => ({ productId: i.productId, ...(i.variantId ? { variantId: i.variantId } : {}), quantity: i.quantity })),
          turnstileToken: ts.token,
        },
      });
      if (!res.ok) {
        ts.reset();
        setBusy(false); setError(res.error);
        setFe(res.fieldErrors ?? {});
        return;
      }
      clear();
      const t = res.data.guestToken ? `?t=${encodeURIComponent(res.data.guestToken)}` : '';
      window.location.assign(`/order/${res.data.orderNumber}${t}`);
    }}>
      <div className="space-y-6">
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="c1">
          <h2 id="c1" className="text-lg font-bold text-flicker-indigo">1. Contact details</h2>
          {!me && <p className="mt-1 text-sm text-stone-600">Have an account? <Link href="/account/login?next=/checkout" className="font-semibold text-flicker-indigo underline">Sign in</Link> for faster checkout and order history, or continue as a guest.</p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="First name" required autoComplete="given-name" value={contact.firstName} onChange={(x) => setContact({ ...contact, firstName: x.target.value })} error={fe.firstName} />
            <Field label="Last name" required autoComplete="family-name" value={contact.lastName} onChange={(x) => setContact({ ...contact, lastName: x.target.value })} error={fe.lastName} />
            <Field label="Email" type="email" required autoComplete="email" readOnly={Boolean(me)} value={contact.email} onChange={(x) => setContact({ ...contact, email: x.target.value })} error={fe.email} hint="We send your order details here." />
            <Field label="Phone" type="tel" required autoComplete="tel" value={contact.phone} onChange={(x) => setContact({ ...contact, phone: x.target.value })} error={fe.phone} hint="We call to confirm delivery." />
          </div>
        </section>
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="c2">
          <h2 id="c2" className="text-lg font-bold text-flicker-indigo">2. Delivery address</h2>
          <p className="mt-1 text-sm text-stone-600">{countries.length > 1 ? 'We deliver across Nigeria and abroad. Choose your country to see the delivery fee (international rates are provisional).' : 'We currently deliver within Nigeria.'}</p>
          {addresses.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">{addresses.map((a) => <button key={a.id} type="button" onClick={() => setAddr({ ...emptyAddress, ...a, line2: a.line2 ?? '', postalCode: a.postalCode ?? '', country: a.country || 'NG' })} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-semibold text-flicker-indigo hover:bg-flicker-grey">{a.label || a.line1}</button>)}</div>
          )}
          <div className="mt-4"><AddressFields v={addr} set={setAddr} fe={fe} prefix="address." countries={countries} /></div>
          {me && <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={saveAddress} onChange={(x) => setSaveAddress(x.target.checked)} /> Save this address to my account</label>}
        </section>
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="c3">
          <h2 id="c3" className="text-lg font-bold text-flicker-indigo">3. Delivery and payment</h2>
          <div className="mt-4 rounded-xl border border-stone-200 p-4 text-sm leading-6" data-testid="checkout-delivery" aria-live="polite">
            <p className="font-semibold text-flicker-indigo">Delivery</p>
            {!international && !addr.state ? <p className="text-stone-600">Choose your state to see the delivery fee and estimated delivery time.</p>
              : shipLoading && !ship ? <p className="text-stone-600">Checking delivery…</p>
              : ship ? (
                <>
                  {ship.express.available && (
                    <fieldset className="mb-3 grid gap-2 sm:grid-cols-2" data-testid="delivery-options">
                      <legend className="sr-only">Delivery option</legend>
                      {(['STANDARD', 'EXPRESS'] as const).map((o) => (
                        <label key={o} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 ${option === o ? 'border-flicker-indigo bg-flicker-cream' : 'border-stone-200'}`}>
                          <input type="radio" name="deliveryOption" value={o} checked={option === o} onChange={() => setOption(o)} className="mt-1 accent-flicker-indigo" />
                          <span><span className="block font-semibold text-flicker-indigo">{o === 'STANDARD' ? 'Standard delivery' : 'Express delivery'}</span>
                            <span className="block text-xs text-stone-600">{o === 'EXPRESS' ? [ship.express.fee !== null ? formatPrice(ship.express.fee, 'NGN') : 'fee confirmed by our team', ship.express.estimate].filter(Boolean).join(' · ') : 'Zone rate'}</span></span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <p className="text-stone-700">{international ? `${ship.countryName}: ` : ship.zoneName ? `${ship.zoneName}${ship.option === 'EXPRESS' ? ' (express)' : ''}: ` : ''}{deliveryFee !== null ? <strong>{formatPrice(deliveryFee, 'NGN')}</strong> : <strong>{quoteRequested ? 'shipping quotation requested' : 'fee to be confirmed'}</strong>}</p>
                  {ship.estimate && <p className="text-stone-600">Estimated delivery: {ship.estimate} after your order is confirmed and paid. Estimates are not guaranteed.</p>}
                  {ship.message && <p className="text-stone-600">{ship.message}</p>}
                </>
              ) : <p className="text-stone-600">Our team will confirm the delivery fee before you pay.</p>}
            {international && (
              <div className="mt-3 space-y-3 border-t border-stone-100 pt-3" data-testid="international-info">
                {couriers.length > 0 && (
                  <label className="block text-stone-700">Preferred courier (optional)
                    <select value={courier} onChange={(x) => setCourier(x.target.value)} className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2">
                      <option value="">No preference: our team recommends one</option>
                      {couriers.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                )}
                <p className="text-xs leading-5 text-stone-600"><strong className="text-stone-700">Customs:</strong> {customsNote}</p>
              </div>
            )}
          </div>
          <div className="mt-4 rounded-xl border-2 border-flicker-indigo bg-flicker-cream p-4 text-sm leading-6">
            <p className="font-semibold text-flicker-indigo">Payment: confirm with our team</p>
            <p className="text-stone-700">After you place your order, our team contacts you to confirm availability{deliveryFee === null ? ', the delivery fee' : ''} and how to pay. <strong>Nothing is charged now</strong>; your order is saved as <em>Pending payment</em>. Online card payment is not available yet.</p>
          </div>
          <label className="mt-4 block text-sm font-medium text-stone-800">Delivery note (optional)
            <textarea maxLength={500} rows={3} value={note} onChange={(x) => setNote(x.target.value)} className="mt-1 block w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" placeholder="Landmark, best time to call…" />
          </label>
        </section>
      </div>
      <aside className="h-fit space-y-4 rounded-2xl bg-white p-6 shadow-soft lg:sticky lg:top-28" aria-labelledby="sum">
        <h2 id="sum" className="text-lg font-bold text-flicker-indigo">Order summary</h2>
        <ul className="divide-y divide-stone-100">
          {lines.map((l) => (
            <li key={l.key} className="flex gap-3 py-3 text-sm">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-flicker-grey">{l.image && <Image src={l.image} alt={l.imageAlt} fill sizes="56px" className="object-cover" />}</div>
              <div className="flex-1"><p className="font-medium text-stone-900">{l.name}</p>{l.variantLabel && <p className="text-stone-500">{l.variantLabel}</p>}<p className="text-stone-500">Qty {l.quantity}{!l.available && <span className="ml-2 font-semibold text-[#9a4528]">{l.needsOption ? 'Choose an option' : 'Not enough stock'}</span>}</p></div>
              <p className="font-semibold">{formatPrice(l.lineTotal, l.currency)}</p>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-stone-200 pt-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="font-semibold" data-testid="checkout-subtotal">{formatPrice(subtotal, currency)}</dd></div>
          <div className="flex justify-between text-stone-600"><dt>Delivery</dt><dd data-testid="checkout-delivery-fee">{deliveryFee !== null ? formatPrice(deliveryFee, 'NGN') : addr.state || international ? pendingLabel : 'Choose a state'}</dd></div>
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-flicker-indigo"><dt>Total</dt><dd data-testid="checkout-total">{formatPrice(total, currency)}{deliveryFee === null && <span className="text-xs font-normal text-stone-500"> + delivery</span>}</dd></div>
        </dl>
        <p className="text-xs text-stone-500">Prices in {currency === 'NGN' ? 'Nigerian Naira (₦)' : currency}. You will be asked to pay in the currency shown on your confirmation. The delivery fee is checked again when you place the order.</p>
        {display !== currency && <p className="text-sm text-stone-600" data-testid="checkout-approx">Approximately <Price amount={total} currency={currency} />{deliveryFee === null ? ' before delivery' : ''}.</p>}
        <CurrencyNote chargeCurrency={currency} />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-flicker-indigo" checked={accept} onChange={(x) => setAccept(x.target.checked)} /><span>I have read the <Link href="/policies/terms" className="underline" target="_blank">Terms</Link>, <Link href="/policies/shipping" className="underline" target="_blank">Shipping</Link>, <Link href="/policies/returns" className="underline" target="_blank">Returns</Link> and <Link href="/policies/privacy" className="underline" target="_blank">Privacy</Link> policies.</span></label>
        {fe.acceptTerms && <p className="text-xs font-medium text-[#9a4528]">{fe.acceptTerms[0]}</p>}
        <FormMessage error={error} />
        {ts.widget}
        <button className={`${btnPrimary} w-full`} disabled={busy || unavailable.length > 0 || !ts.ready}>{busy ? 'Placing order…' : 'Place order'}</button>
        {unavailable.length > 0 && <p className="text-xs text-[#9a4528]">Choose an option for, or reduce the quantity of, the marked items in your <Link href="/cart" className="underline">cart</Link>.</p>}
      </aside>
    </form>
  );
}
