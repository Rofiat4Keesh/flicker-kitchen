import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import ProductBuyBox from '@/components/ProductBuyBox';
import ProductGallery from '@/components/ProductGallery';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import WishlistButton from '@/components/WishlistButton';
import type { Metadata } from 'next';
import { getProductBySlug, getStoreProducts, mergedProductRedirect } from '@/lib/products';
import VariantPurchase from '@/components/VariantPurchase';
import DeliveryCheck from '@/components/DeliveryCheck';
import ProductRail from '@/components/ProductRail';
import { absoluteUrl, jsonLd } from '@/lib/site';
import { productReviews } from '@/lib/reviews';
import ProductReviews from '@/components/ProductReviews';
import { CurrencyNote, Price } from '@/components/CurrencyProvider';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = (await params).slug;
  const p = await getProductBySlug(slug);
  if (!p) return { title: 'Product not found | FLICKER', robots: { index: false } };
  const image = p.images[0]?.url;
  return {
    title: `${p.name} | FLICKER`,
    description: p.description,
    alternates: { canonical: `/products/${slug}` },
    openGraph: { type: 'website', title: p.name, description: p.description ?? undefined, url: `/products/${slug}`, images: image ? [{ url: absoluteUrl(image), alt: p.images[0].alt }] : undefined },
  };
}

export default async function ProductPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ variant?: string | string[] }> }) {
  const slug = (await params).slug;
  const p = await getProductBySlug(slug);
  if (!p) {
    // A listing grouped into another product as a variant: its page moved there.
    const moved = await mergedProductRedirect(slug);
    if (moved) permanentRedirect(moved);
    notFound();
  }
  const wanted = (await searchParams).variant;
  const initialVariantId = typeof wanted === 'string' ? wanted : null;
  const hasVariants = p.variants.length > 0;
  const [reviews, related] = await Promise.all([
    productReviews(p.id),
    p.categorySlug ? getStoreProducts({ categorySlug: p.categorySlug, limit: 4, excludeIds: [p.id] }) : getStoreProducts({ limit: 4, excludeIds: [p.id] }),
  ]);
  // Structured data from real catalogue fields only (no ratings or reviews are invented).
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku, description: p.description ?? undefined,
    image: p.images.map((i) => absoluteUrl(i.url)), brand: { '@type': 'Brand', name: 'FLICKER' }, category: p.category,
    offers: hasVariants
      ? p.variants.map((v) => ({ '@type': 'Offer', url: absoluteUrl(`/products/${slug}?variant=${v.id}`), sku: v.sku ?? undefined, name: p.optionNames.map((n) => v.options[n]).join(' / '), priceCurrency: p.currency, price: v.price.toFixed(2), availability: v.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', seller: { '@type': 'Organization', name: 'FLICKER KITCHEN SYNERGY LTD.' } }))
      : { '@type': 'Offer', url: absoluteUrl(`/products/${slug}`), priceCurrency: p.currency, price: p.price.toFixed(2), availability: p.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', seller: { '@type': 'Organization', name: 'FLICKER KITCHEN SYNERGY LTD.' } },
    ...(reviews.count > 0 && reviews.average !== null ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 } } : {}),
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(productLd)} />
    <SiteHeader />
    <main id="main" className="bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-stone-500">
          <Link href="/shop" className="hover:text-flicker-indigo">Shop</Link>
          {p.categorySlug && <> / <Link href={`/shop?category=${p.categorySlug}`} className="hover:text-flicker-indigo">{p.category}</Link></>}
          {' / '}<span className="text-stone-800">{p.name}</span>
        </nav>
        <div className="grid gap-10 lg:grid-cols-2">
          <ProductGallery images={p.images} name={p.name} category={p.category} />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">{p.category}</p>
            <div className="mt-2 flex items-start justify-between gap-4"><h1 className="text-3xl font-semibold tracking-tight text-flicker-indigo sm:text-4xl">{p.name}</h1><WishlistButton productId={p.id} productName={p.name} className="shrink-0 border border-stone-200" /></div>
            {hasVariants ? (
              <>
                {p.description && <p className="mt-4 text-base leading-7 text-stone-700">{p.description}</p>}
                <VariantPurchase productId={p.id} productName={p.name} currency={p.currency} optionNames={p.optionNames} variants={p.variants} initialVariantId={initialVariantId} />
              </>
            ) : (
              <>
                <p className="mt-4 text-2xl font-bold text-flicker-indigo">
                  <Price amount={p.price} currency={p.currency} />
                  {p.compareAt && <Price className="ml-3 text-base font-normal text-stone-400 line-through" amount={p.compareAt} currency={p.currency} />}
                </p>
                <div className="mt-1"><CurrencyNote chargeCurrency={p.currency} /></div>
                <p className={`mt-2 text-sm font-medium ${p.inStock ? 'text-flicker-indigo' : 'text-[#9a4528]'}`}>{p.inStock ? '● In stock' : '● Out of stock'}</p>
                {p.description && <p className="mt-5 text-base leading-7 text-stone-700">{p.description}</p>}
                <div className="mt-7"><ProductBuyBox productId={p.id} productName={p.name} inStock={p.inStock} /></div>
                <div className="mt-6"><DeliveryCheck productId={p.id} /></div>
              </>
            )}
            {p.longDescription && p.longDescription !== p.description && (
              <section className="mt-10 border-t border-stone-200 pt-6">
                <h2 className="font-semibold text-flicker-indigo">Details</h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-stone-700">{p.longDescription}</p>
              </section>
            )}
            {!hasVariants && (p.sku || p.weightKg || p.dimensionsCm) && (
              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-stone-600 sm:grid-cols-3">
                {p.sku && <div><dt className="font-semibold text-stone-700">SKU</dt><dd>{p.sku}</dd></div>}
                {p.weightKg && <div><dt className="font-semibold text-stone-700">Weight</dt><dd>{p.weightKg} kg</dd></div>}
                {p.dimensionsCm && <div><dt className="font-semibold text-stone-700">Size (L × W × H)</dt><dd>{p.dimensionsCm.join(' × ')} cm</dd></div>}
              </dl>
            )}
          </div>
        </div>
        <ProductReviews productId={p.id} {...reviews} />
      </div>
      <ProductRail id="related" eyebrow="You may also like" title={p.categorySlug ? `More from ${p.category}` : 'More to discover'} href={p.categorySlug ? `/shop?category=${p.categorySlug}` : '/shop'} products={related.products} tone="accent" />
    </main>
    <SiteFooter />
  </>;
}
