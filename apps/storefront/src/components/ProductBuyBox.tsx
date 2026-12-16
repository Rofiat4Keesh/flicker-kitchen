'use client';
import { useState } from 'react';
import AddToCartButton from './AddToCartButton';
import { MAX_QTY } from './CartProvider';

export default function ProductBuyBox({ productId, variantId, productName, inStock }: { productId: string; variantId?: string | null; productName: string; inStock: boolean }) {
  const [qty, setQty] = useState(1);
  if (!inStock) return <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">This item is currently out of stock. Please check back soon or <a href="/contact" className="font-semibold text-flicker-indigo underline">contact us</a>.</p>;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex items-center rounded-full border border-stone-300 bg-white" role="group" aria-label="Quantity">
        <button type="button" className="px-4 py-3 text-lg text-flicker-indigo disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">−</button>
        <span className="min-w-8 text-center font-semibold" aria-live="polite">{qty}</span>
        <button type="button" className="px-4 py-3 text-lg text-flicker-indigo disabled:opacity-40" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Increase quantity">+</button>
      </div>
      <AddToCartButton productId={productId} variantId={variantId} productName={productName} quantity={qty} large />
    </div>
  );
}
