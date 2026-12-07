'use client';
import { useCart } from './CartProvider';

export default function WishlistButton({ productId, productName, preview, className = '' }: { productId: string; productName: string; preview?: boolean; className?: string }) {
  const { wishlist, toggleWish, ready } = useCart();
  const saved = ready && wishlist.includes(productId);
  return (
    <button
      type="button"
      disabled={preview}
      onClick={() => toggleWish(productId)}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${productName} from wishlist` : `Add ${productName} to wishlist`}
      title={preview ? 'Starter preview item' : saved ? 'Saved to wishlist' : 'Save to wishlist'}
      className={`grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg text-flicker-indigo transition hover:bg-white disabled:opacity-50 ${className}`}
    >
      <span aria-hidden className={saved ? 'text-flicker-orange-deep' : ''}>{saved ? '♥' : '♡'}</span>
    </button>
  );
}
