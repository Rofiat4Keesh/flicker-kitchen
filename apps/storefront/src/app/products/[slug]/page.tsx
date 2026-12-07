import Link from 'next/link';
import { notFound } from 'next/navigation';
import ProductBuyBox from '@/components/ProductBuyBox';
import ProductGallery from '@/components/ProductGallery';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import WishlistButton from '@/components/WishlistButton';
import { getProductBySlug } from '@/lib/products';
import { CurrencyNote, Price } from '@/components/CurrencyProvider';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const p = await getProductBySlug((await params).slug);
  return { title: p ? `${p.name} | FLICKER` : 'Product not found | FLICKER', description: p?.description };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = await getProductBySlug((await params).slug);
  if (!p) notFound();
  return <>
    <SiteHeader />
    <main className="bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-stone-500">
          <Link href="/shop" className="hover:text-flicker-indigo">Shop</Link>
          {p.categorySlug && <> / <Link href={`/shop?category=${p.categorySlug}`} className="hover:text-flicker-indigo">{p.category}</Link></>}
          {' / '}<span className="text-stone-800">{p.name}</span>
        </nav>
        <div className="grid gap-10 lg:grid-cols-2">
          <ProductGallery images={p.images} name={p.name} />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">{p.category}</p>
            <div className="mt-2 flex items-start justify-between gap-4"><h1 className="text-3xl font-semibold tracking-tight text-flicker-indigo sm:text-4xl">{p.name}</h1><WishlistButton productId={p.id} productName={p.name} className="shrink-0 border border-stone-200" /></div>
            <p className="mt-4 text-2xl font-bold text-flicker-indigo">
              <Price amount={p.price} currency={p.currency} />
              {p.compareAt && <Price className="ml-3 text-base font-normal text-stone-400 line-through" amount={p.compareAt} currency={p.currency} />}
            </p>
            <div className="mt-1"><CurrencyNote chargeCurrency={p.currency} /></div>
            <p className={`mt-2 text-sm font-medium ${p.inStock ? 'text-flicker-indigo' : 'text-[#9a4528]'}`}>{p.inStock ? '● In stock' : '● Out of stock'}</p>
            {p.description && <p className="mt-5 text-base leading-7 text-stone-700">{p.description}</p>}
            <div className="mt-7"><ProductBuyBox productId={p.id} productName={p.name} inStock={p.inStock} /></div>
            {p.longDescription && p.longDescription !== p.description && (
              <section className="mt-10 border-t border-stone-200 pt-6">
                <h2 className="font-semibold text-flicker-indigo">Details</h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-stone-700">{p.longDescription}</p>
              </section>
            )}
            {p.sku && <p className="mt-6 text-xs text-stone-500">SKU: {p.sku}</p>}
          </div>
        </div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
