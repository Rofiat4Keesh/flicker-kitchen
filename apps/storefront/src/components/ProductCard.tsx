import Link from 'next/link';
import type { StoreProduct } from '@/lib/products';
import { Price } from './CurrencyProvider';
import AddToCartButton from './AddToCartButton';
import ProductImage from './ProductImage';
import Stars from './Stars';
import WishlistButton from './WishlistButton';

export default function ProductCard({ product, priority = false }: { product: StoreProduct; priority?: boolean }) {
  const href = product.slug ? `/products/${product.slug}` : '/shop';
  const saving = product.compareAt && product.compareAt > product.price ? Math.round((1 - product.price / product.compareAt) * 100) : 0;
  const soldOut = product.inStock === false;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl bg-white shadow-soft ring-1 ring-stone-100 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-square overflow-hidden bg-[#eeeae1]">
        <Link href={href} tabIndex={-1} aria-hidden className="absolute inset-0">
          <ProductImage category={product.category} src={product.image} alt={product.imageAlt ?? product.name} priority={priority} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className={`transition duration-500 group-hover:scale-105 ${soldOut ? 'opacity-60' : ''}`} />
        </Link>
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1">
          {saving > 0 && <span className="rounded-full bg-flicker-orange px-2.5 py-1 text-[11px] font-bold text-flicker-indigo">−{saving}%</span>}
          {product.tag && <span className="rounded-full bg-flicker-cream px-2.5 py-1 text-[11px] font-semibold text-flicker-indigo">{product.tag}</span>}
          {soldOut && <span className="rounded-full bg-stone-800 px-2.5 py-1 text-[11px] font-semibold text-white">Out of stock</span>}
        </div>
        <WishlistButton productId={product.id} productName={product.name} className="absolute right-2.5 top-2.5" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
        <p className="text-[11px] uppercase tracking-[.12em] text-stone-500">{product.category}</p>
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-stone-900 sm:text-[15px]"><Link href={href} className="hover:text-flicker-indigo hover:underline underline-offset-2">{product.name}</Link></h3>
        {product.rating && <Stars average={product.rating.average} count={product.rating.count} />}
        <p className="mt-auto pt-1 font-bold text-flicker-indigo">{product.priceFrom && <span className="text-xs font-semibold text-stone-500">From </span>}<Price amount={product.price} currency={product.currency} />{saving > 0 && <Price className="ml-2 text-xs font-normal text-stone-400 line-through" amount={product.compareAt!} currency={product.currency} />}</p>
        {soldOut ? (
          <p className="rounded-full bg-stone-100 px-4 py-2.5 text-center text-sm font-semibold text-stone-500">Out of stock</p>
        ) : product.hasOptions ? (
          // Products with options (colour, size…) are added from their page, where the option is chosen.
          <Link href={href} className="inline-flex w-fit rounded-full bg-flicker-orange px-5 py-2.5 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26] focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo focus-visible:ring-offset-2" aria-label={`Choose options for ${product.name}`} data-testid="choose-options">Choose options</Link>
        ) : (
          <AddToCartButton productId={product.id} productName={product.name} />
        )}
      </div>
    </article>
  );
}
