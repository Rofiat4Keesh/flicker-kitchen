'use client';
import { useCart } from './CartProvider';
import { Icon } from './Icons';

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
      className={`grid h-9 w-9 place-items-center rounded-full bg-white/95 text-flicker-indigo shadow-sm transition hover:scale-105 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange ${className}`}
    >
      <Icon name={saved ? 'heartFilled' : 'heart'} className={`h-5 w-5 ${saved ? 'text-flicker-orange-deep' : ''}`} />
    </button>
  );
}
