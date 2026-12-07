import Image from 'next/image';
import type { StoreProduct } from '@/lib/products';
import { formatPrice } from '@/lib/products';
import AddToCartButton from './AddToCartButton';
export default function ProductCard({ product }: { product: StoreProduct }) {
  return <article className="group overflow-hidden rounded-2xl bg-white shadow-soft">
    <div className="relative aspect-[4/4.4] overflow-hidden bg-[#eeeae1]">
      {product.image ? <Image src={product.image} alt={product.imageAlt ?? product.name} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full w-full place-items-center text-3xl font-black tracking-[-.07em] text-flicker-green/25" aria-hidden>FLICKER</div>}
      {product.tag && <span className="absolute left-3 top-3 rounded-full bg-flicker-ivory px-3 py-1 text-[11px] font-semibold text-flicker-green">{product.tag}</span>}
      <button aria-label={`Add ${product.name} to wishlist`} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg text-flicker-green">♡</button>
    </div>
    <div className="space-y-2 p-4">
      <p className="text-[11px] uppercase tracking-[.12em] text-stone-500">{product.category}</p>
      <h3 className="min-h-11 font-semibold text-stone-900">{product.name}</h3>
      <p className="font-bold text-flicker-green">{formatPrice(product.price, product.currency)}</p>
      <AddToCartButton />
    </div>
  </article>;
}
