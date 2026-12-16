'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Price } from './CurrencyProvider';
import AddToCartButton from './AddToCartButton';
import { useCart } from './CartProvider';
import { useQuote } from './useQuote';

export default function WishlistView() {
  const { wishlist, ready, toggleWish } = useCart();
  const { quote, error, loading } = useQuote(wishlist.map((productId) => ({ productId, quantity: 1 })), ready);
  if (!ready || (loading && !quote)) return <p className="py-16 text-center text-stone-500">Loading…</p>;
  if (error) return <p role="alert" className="rounded-2xl bg-rose-50 p-6 text-rose-800">{error}</p>;
  if (!quote || quote.lines.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-12 text-center shadow-soft">
        <p className="text-lg font-semibold text-flicker-indigo">Your wishlist is empty.</p>
        <p className="mt-2 text-sm text-stone-600">Tap the ♡ on any product to save it here.</p>
        <Link href="/shop" className="mt-6 inline-flex rounded-full bg-flicker-indigo px-7 py-3.5 text-sm font-semibold text-white">Browse products</Link>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {quote.lines.map((l) => (
        <li key={l.key} className="flex gap-4 rounded-2xl bg-white p-4 shadow-soft">
          <Link href={`/products/${l.slug}`} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#eeeae1]">
            {l.image && <Image src={l.image} alt={l.imageAlt} fill sizes="96px" className="object-cover" />}
          </Link>
          <div className="min-w-0 space-y-2">
            <Link href={`/products/${l.slug}`} className="font-semibold text-stone-900 hover:text-flicker-indigo">{l.name}</Link>
            <p className="font-bold text-flicker-indigo">{l.needsOption && <span className="text-xs font-semibold text-stone-500">From </span>}<Price amount={l.unitPrice} currency={l.currency} /></p>
            {l.needsOption
              ? <Link href={`/products/${l.slug}`} className="inline-flex rounded-full bg-flicker-orange px-5 py-2.5 text-sm font-semibold text-flicker-indigo">Choose options</Link>
              : <AddToCartButton productId={l.productId} productName={l.name} />}
            <button type="button" onClick={() => toggleWish(l.productId)} className="text-sm text-stone-500 underline">Remove</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
