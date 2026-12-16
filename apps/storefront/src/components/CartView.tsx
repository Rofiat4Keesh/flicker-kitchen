'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect } from 'react';
import { CurrencyNote, Price } from './CurrencyProvider';
import { MAX_QTY, useCart } from './CartProvider';
import { useQuote } from './useQuote';

export default function CartView() {
  const { items, ready, setQuantity, remove, move, clear } = useCart();
  const { quote, error, loading } = useQuote(items, ready);

  // Drop items the shop no longer sells (deleted, archived or set to draft in the Admin Portal).
  useEffect(() => {
    if (quote?.removed.length) quote.removed.forEach((key) => remove(key));
    // A product grouped into another one as a variant: the line follows it.
    if (quote?.moved.length) quote.moved.forEach((m) => move(m.from, { productId: m.productId, variantId: m.variantId }));
  }, [quote, remove, move]);

  if (!ready || (loading && !quote)) return <p className="py-16 text-center text-stone-500" aria-live="polite">Loading your cart…</p>;
  if (error) return <p role="alert" className="rounded-2xl bg-rose-50 p-6 text-rose-800">{error}</p>;
  if (!quote || quote.lines.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-12 text-center shadow-soft">
        <p className="text-lg font-semibold text-flicker-indigo">Your cart is empty.</p>
        <Link href="/shop" className="mt-6 inline-flex rounded-full bg-flicker-indigo px-7 py-3.5 text-sm font-semibold text-white hover:bg-[#0A2230]">Start shopping</Link>
      </div>
    );
  }
  const unavailable = quote.lines.some((l) => !l.available);
  const needsOption = quote.lines.some((l) => l.needsOption);
  return (
    <div className="grid gap-8 lg:grid-cols-3">
      <ul className="space-y-4 lg:col-span-2" aria-label="Cart items">
        {quote.lines.map((l) => (
          <li key={l.key} className="flex gap-4 rounded-2xl bg-white p-4 shadow-soft" data-testid="cart-line">
            <Link href={`/products/${l.slug}`} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#eeeae1]">
              {l.image ? <Image src={l.image} alt={l.imageAlt} fill sizes="96px" className="object-cover" /> : <span className="grid h-full place-items-center text-xs font-black text-flicker-indigo/30">FLICKER</span>}
            </Link>
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <Link href={`/products/${l.slug}${l.variantId ? `?variant=${l.variantId}` : ''}`} className="font-semibold text-stone-900 hover:text-flicker-indigo">{l.name}</Link>
                {l.variantLabel && <p className="text-sm text-stone-600" data-testid="cart-variant">{l.variantLabel}</p>}
                <p className="text-sm text-stone-600">{l.needsOption ? 'From ' : ''}<Price amount={l.unitPrice} currency={l.currency} /> each</p>
                {l.needsOption ? <p className="text-sm font-medium text-[#9a4528]"><Link href={`/products/${l.slug}`} className="underline">Choose an option</Link> to buy this item</p>
                  : !l.available && <p className="text-sm font-medium text-[#9a4528]">Not enough stock for this quantity</p>}
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center rounded-full border border-stone-300" role="group" aria-label={`Quantity of ${l.name}`}>
                  <button type="button" className="px-3 py-1.5 text-lg text-flicker-indigo" onClick={() => setQuantity(l.key, l.quantity - 1)} aria-label={`Decrease quantity of ${l.name}`}>−</button>
                  <span className="min-w-6 text-center text-sm font-semibold">{l.quantity}</span>
                  <button type="button" className="px-3 py-1.5 text-lg text-flicker-indigo disabled:opacity-40" disabled={l.quantity >= MAX_QTY} onClick={() => setQuantity(l.key, l.quantity + 1)} aria-label={`Increase quantity of ${l.name}`}>+</button>
                </div>
                <p className="w-28 text-right font-semibold tabular-nums text-flicker-indigo">{l.needsOption ? '—' : <Price amount={l.lineTotal} currency={l.currency} />}</p>
                <button type="button" onClick={() => remove(l.key)} className="text-sm text-stone-500 underline hover:text-[#9a4528]" aria-label={`Remove ${l.name} from cart`}>Remove</button>
              </div>
            </div>
          </li>
        ))}
        <li><button type="button" onClick={() => window.confirm('Remove all items from your cart?') && clear()} className="text-sm text-stone-500 underline hover:text-[#9a4528]">Empty cart</button></li>
      </ul>
      <aside className="h-fit rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="summary">
        <h2 id="summary" className="text-lg font-semibold text-flicker-indigo">Order summary</h2>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between"><dt>Items</dt><dd>{quote.itemCount}</dd></div>
          {Object.entries(quote.subtotals).map(([cur, amt]) => (
            <div key={cur} className="flex justify-between text-base font-semibold"><dt>Subtotal{Object.keys(quote.subtotals).length > 1 ? ` (${cur})` : ''}</dt><dd className="tabular-nums" data-testid="cart-subtotal"><Price amount={amt!} currency={cur as 'NGN' | 'USD'} /></dd></div>
          ))}
          <div className="flex justify-between text-stone-500"><dt>Delivery</dt><dd>Confirmed after you order</dd></div>
        </dl>
        <div className="mt-3"><CurrencyNote chargeCurrency={(Object.keys(quote.subtotals)[0] as 'NGN' | 'USD') ?? 'NGN'} /></div>
        {unavailable && !needsOption && <p className="mt-4 text-sm text-[#9a4528]">Please reduce the highlighted quantities.</p>}
        {unavailable ? (
          <p className="mt-6 rounded-xl bg-[#9a4528]/10 px-4 py-3 text-sm text-[#7a3520]">{needsOption ? 'Choose an option for the highlighted items, or remove them, to continue.' : 'Some items do not have enough stock. Reduce the quantity to continue.'}</p>
        ) : (
          <Link href="/checkout" className="mt-6 flex w-full items-center justify-center rounded-full bg-flicker-orange px-6 py-3.5 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26]" data-testid="checkout-link">Proceed to checkout</Link>
        )}
        <p className="mt-3 text-xs leading-5 text-stone-500">Nothing is charged online: our team confirms the delivery fee and payment with you after you order.</p>
        <Link href="/shop" className="mt-4 block text-center text-sm font-semibold text-flicker-indigo">← Continue shopping</Link>
      </aside>
    </div>
  );
}
