'use client';
import { useCart } from './CartProvider';

export default function WishlistButton({ productId, productName, className = '' }: { productId: string; productName: string; className?: string }) {
  const { wishlist, toggleWish, ready } = useCart();
  const saved = ready && wishlist.includes(productId);
  return (
    <button
      type="button"
      onClick={() => toggleWish(productId)}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${productName} from wishlist` : `Add ${productName} to wishlist`}
      title={saved ? 'Saved to wishlist' : 'Save to wishlist'}
      className={`grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg text-flicker-indigo transition hover:bg-white ${className}`}
    >
      <span aria-hidden className={saved ? 'text-flicker-orange-deep' : ''}>{saved ? '♥' : '♡'}</span>
    </button>
  );
}
