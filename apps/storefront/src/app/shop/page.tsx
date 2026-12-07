import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { getActiveCategories, getStoreProducts, type ProductSort } from '@/lib/products';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shop all | FLICKER', alternates: { canonical: '/shop' } };

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const categorySlug = sp.category && /^[a-z0-9-]{1,200}$/.test(sp.category) ? sp.category : undefined;
  const newOnly = sp.new === '1';
  const dealsOnly = sp.deals === '1';
  const sort: ProductSort = (['featured', 'newest', 'price-asc', 'price-desc'] as const).find((x) => x === sp.sort) ?? 'featured';
  const [{ products, source }, categories] = await Promise.all([getStoreProducts({ q, categorySlug, newOnly, dealsOnly, sort }), getActiveCategories()]);
  const activeCategory = categories.find((c) => c.slug === categorySlug);
  const title = dealsOnly ? 'Deals' : newOnly ? 'New arrivals' : activeCategory ? activeCategory.name : q ? `Results for “${q}”` : 'Shop all';
  const keep = { q, category: categorySlug, new: newOnly ? '1' : undefined, deals: dealsOnly ? '1' : undefined };
  const chip = (active: boolean) => `rounded-full px-4 py-2 text-sm font-medium transition ${active ? 'bg-flicker-indigo text-white' : 'bg-white text-flicker-indigo hover:bg-flicker-grey'}`;
  return <>
    <SiteHeader />
    <main id="main" className="min-h-screen bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">The FLICKER collection</p>
        <h1 className="mt-2 text-4xl font-semibold text-flicker-indigo">{title}</h1>
        <p className="mt-3 max-w-xl text-sm text-stone-600">Thoughtful kitchen and home essentials for a more beautiful everyday.</p>

        <form action="/shop" role="search" className="mt-8 flex max-w-xl gap-2">
          <label htmlFor="search" className="sr-only">Search products</label>
          <input id="search" name="q" type="search" defaultValue={q ?? ''} autoFocus={sp.search === '1'} placeholder="Search kettles, cookware, storage…" className="w-full rounded-full border border-stone-300 bg-white px-5 py-3 text-sm focus:border-flicker-indigo focus:outline-none focus:ring-2 focus:ring-flicker-indigo/30" />
          {categorySlug && <input type="hidden" name="category" value={categorySlug} />}
          <button type="submit" className="rounded-full bg-flicker-indigo px-6 py-3 text-sm font-semibold text-white hover:bg-[#0A2230]">Search</button>
        </form>

        {categories.length > 0 && (
          <nav aria-label="Categories" className="mt-6 flex flex-wrap gap-2">
            <Link href="/shop" className={chip(!categorySlug && !newOnly && !dealsOnly)}>All</Link>
            <Link href="/shop?new=1" className={chip(newOnly)}>New arrivals</Link>
            <Link href="/shop?deals=1" className={chip(dealsOnly)}>Deals</Link>
            {categories.map((c) => <Link key={c.id} href={`/shop?category=${c.slug}`} className={chip(c.slug === categorySlug)} aria-current={c.slug === categorySlug ? 'page' : undefined}>{c.name}</Link>)}
          </nav>
        )}

        {source !== 'unavailable' && (
          <form action="/shop" className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3 text-sm">
            <p className="text-stone-600" data-testid="result-count">{products.length} product{products.length === 1 ? '' : 's'}</p>
            {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <label className="flex items-center gap-2 text-stone-700">Sort by
              <select name="sort" defaultValue={sort} className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-sm">
                <option value="featured">Featured</option>
                <option value="newest">Newest</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
              </select>
            </label>
            <button type="submit" className="rounded-full border border-flicker-indigo px-4 py-1.5 font-semibold text-flicker-indigo hover:bg-white">Apply</button>
          </form>
        )}
        {source === 'unavailable' ? (
          <div role="alert" className="mt-10 rounded-2xl bg-white p-10 text-center shadow-soft">
            <p className="font-semibold text-flicker-indigo">The shop is temporarily unavailable.</p>
            <p className="mt-2 text-sm text-stone-600">Please try again in a few minutes.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="mt-10 rounded-2xl bg-white p-10 text-center shadow-soft">
            {q || categorySlug || newOnly || dealsOnly ? (
              <>
                <p className="font-semibold text-flicker-indigo">No products found.</p>
                <p className="mt-2 text-sm text-stone-600">Try another search or <Link href="/shop" className="font-semibold text-flicker-indigo underline">view all products</Link>.</p>
              </>
            ) : (
              <>
                <p className="font-semibold text-flicker-indigo">New products are coming soon.</p>
                <p className="mt-2 text-sm text-stone-600">Questions? Email <a href="mailto:contact@flickerkitchensyn.com" className="font-semibold text-flicker-indigo underline">contact@flickerkitchensyn.com</a>.</p>
              </>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        )}
      </div>
    </main>
    <SiteFooter />
  </>;
}
