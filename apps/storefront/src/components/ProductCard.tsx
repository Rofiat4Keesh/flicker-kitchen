import Image from 'next/image';
import Link from 'next/link';
import type { StoreProduct } from '@/lib/products';
import { Price } from './CurrencyProvider';
import AddToCartButton from './AddToCartButton';
import WishlistButton from './WishlistButton';

export default function ProductCard({ product }: { product: StoreProduct }) {
  const href = product.slug ? `/products/${product.slug}` : '/shop';
  return <article className="group relative overflow-hidden rounded-2xl bg-white shadow-soft">
    <div className="relative aspect-[4/4.4] overflow-hidden bg-[#eeeae1]">
      <Link href={href} tabIndex={-1} aria-hidden className="absolute inset-0">
        {product.image ? <Image src={product.image} alt={product.imageAlt ?? product.name} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full w-full place-items-center text-3xl font-black tracking-[-.07em] text-flicker-indigo/25">FLICKER</div>}
      </Link>
      {product.tag && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-flicker-cream px-3 py-1 text-[11px] font-semibold text-flicker-indigo">{product.tag}</span>}
      <WishlistButton productId={product.id} productName={product.name} preview={product.preview} className="absolute right-3 top-3" />
    </div>
    <div className="space-y-2 p-4">
      <p className="text-[11px] uppercase tracking-[.12em] text-stone-500">{product.category}</p>
      <h3 className="min-h-11 font-semibold text-stone-900"><Link href={href} className="hover:text-flicker-indigo hover:underline underline-offset-2">{product.name}</Link></h3>
      <p className="font-bold text-flicker-indigo"><Price amount={product.price} currency={product.currency} />{product.compareAt && <Price className="ml-2 text-xs font-normal text-stone-400 line-through" amount={product.compareAt} currency={product.currency} />}</p>
      <AddToCartButton productId={product.id} productName={product.name} preview={product.preview} />
    </div>
  </article>;
}
