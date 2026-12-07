import ProductCard from '@/components/ProductCard';
import { getStoreProducts } from '@/lib/products';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';

export default async function ShopPage() {
  const { products, source } = await getStoreProducts();
  return <main className="min-h-screen bg-flicker-ivory"><header className="border-b border-stone-200 px-5 py-5"><a href="/" className="text-2xl font-black tracking-[-.07em] text-flicker-green">FLICKER</a></header><div className="mx-auto max-w-7xl px-4 py-12 sm:px-6"><p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-terracotta">The FLICKER collection</p><h1 className="mt-2 text-4xl font-semibold text-flicker-green">Shop all</h1><p className="mt-3 max-w-xl text-sm text-stone-600">Thoughtful kitchen and home essentials for a more beautiful everyday.</p><div className="mt-9 grid grid-cols-2 gap-4 md:grid-cols-4">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div>{source === 'starter' && <p className="mt-8 text-xs text-stone-500">Starter catalogue preview. Live product data will load from the connected PostgreSQL database.</p>}</div></main>;
}
