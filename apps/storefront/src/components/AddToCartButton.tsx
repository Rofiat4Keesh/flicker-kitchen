'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useCart } from './CartProvider';

export default function AddToCartButton({ productId, variantId, productName, quantity = 1, large }: { productId: string; variantId?: string | null; productName: string; quantity?: number; large?: boolean }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const size = large ? 'px-7 py-3.5 text-base' : 'px-5 py-2.5 text-sm';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => {
          add(productId, quantity, variantId);
          setAdded(true);
          window.setTimeout(() => setAdded(false), 2500);
        }}
        aria-label={`Add ${productName} to cart`}
        className={`rounded-full bg-flicker-orange font-semibold text-flicker-indigo transition hover:bg-[#FF8F26] focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo focus-visible:ring-offset-2 ${size}`}
      >
        {added ? 'Added ✓' : 'Add to cart'}
      </button>
      <span aria-live="polite" className="text-sm">
        {added && <Link href="/cart" className="font-semibold text-flicker-indigo underline underline-offset-2">View cart</Link>}
      </span>
    </div>
  );
}
