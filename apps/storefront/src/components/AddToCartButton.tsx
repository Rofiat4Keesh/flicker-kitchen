'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useCart } from './CartProvider';

export default function AddToCartButton({ productId, productName, preview, quantity = 1, large }: { productId: string; productName: string; preview?: boolean; quantity?: number; large?: boolean }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const size = large ? 'px-7 py-3.5 text-base' : 'px-5 py-2.5 text-sm';
  if (preview) {
    return (
      <button type="button" disabled title="Starter preview item. Add real products in the Admin Portal to sell them." className={`cursor-not-allowed rounded-full bg-stone-200 font-semibold text-stone-500 ${size}`}>
        Preview item
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => {
          add(productId, quantity);
          setAdded(true);
          window.setTimeout(() => setAdded(false), 2500);
        }}
        aria-label={`Add ${productName} to cart`}
        className={`rounded-full bg-flicker-green font-semibold text-white transition hover:bg-[#123d32] focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-gold focus-visible:ring-offset-2 ${size}`}
      >
        {added ? 'Added ✓' : 'Add to cart'}
      </button>
      <span aria-live="polite" className="text-sm">
        {added && <Link href="/cart" className="font-semibold text-flicker-green underline underline-offset-2">View cart</Link>}
      </span>
    </div>
  );
}
