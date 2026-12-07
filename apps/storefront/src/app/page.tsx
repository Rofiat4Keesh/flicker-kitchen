import Link from 'next/link';
import { Icon, type IconName } from '@/components/Icons';
import { FlameMark } from '@/components/Logo';
import ProductImage from '@/components/ProductImage';
import ProductRail from '@/components/ProductRail';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { Price } from '@/components/CurrencyProvider';
import { getHomeCategories, getStoreProducts, type StoreProduct } from '@/lib/products';
import { jsonLd, SITE_URL } from '@/lib/site';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';
export const metadata = { alternates: { canonical: '/' } };

const TRUST: [IconName, string, string][] = [
  ['truck', 'Delivery across Nigeria', 'Fee shown at checkout, or confirmed by our team'],
  ['shield', 'Nothing charged online', 'Your order is confirmed with you before you pay'],
  ['phone', 'Real people to help', '+234 907 129 1351 · contact@flickerkitchensyn.com'],
  ['tag', 'Clear naira prices', 'Other currencies shown as estimates'],
];

/**
 * Home page merchandising. Every section is built from real catalogue data managed in the Admin
 * Portal (featured, deals, new arrivals, categories) and is left out when it would be empty.
 */
export default async function HomePage() {
  const [featured, deals, fresh, categories] = await Promise.all([
    getStoreProducts({ featuredOnly: true, limit: 8 }),
    getStoreProducts({ dealsOnly: true, limit: 8 }),
    getStoreProducts({ newOnly: true, sort: 'newest', limit: 8 }),
    getHomeCategories(),
  ]);
  const shown = new Set([...featured.products, ...deals.products, ...fresh.products].map((p) => p.id));
  const more = await getStoreProducts({ sort: 'newest', limit: 8, excludeIds: [...shown] });
  const unavailable = featured.source === 'unavailable';
  const hasProducts = shown.size + more.products.length > 0;
  const spotlight: StoreProduct | undefined = [...featured.products, ...fresh.products, ...more.products].find((p) => p.image);
  const topCategories = categories.slice(0, 3);
  const categoryRails = await Promise.all(topCategories.map(async (c) => ({ c, products: (await getStoreProducts({ categorySlug: c.slug, limit: 4 })).products })));

  const orgLd = {
    '@context': 'https://schema.org', '@type': 'Organization', name: 'FLICKER KITCHEN SYNERGY LTD.', url: SITE_URL,
    email: 'contact@flickerkitchensyn.com', telephone: '+2349071291351',
    address: { '@type': 'PostalAddress', addressLocality: 'Kubwa, Abuja', addressCountry: 'NG' },
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(orgLd)} />
    <SiteHeader />
    <main id="main">
      <section id="home" className="relative isolate overflow-hidden bg-flicker-indigo">
        <div aria-hidden className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_85%_20%,rgba(255,122,0,.30),transparent_42%),linear-gradient(120deg,#0A2230,#0F2D3A_55%,#163E55)]" />
        <FlameMark className="pointer-events-none absolute -left-24 bottom-[-6rem] -z-10 h-[420px] w-[420px] opacity-[.07]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-14 sm:py-16 lg:grid-cols-[1.15fr_.85fr] lg:px-8 lg:py-20">
          <div className="text-white">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[.28em] text-[#FFB366]">Flicker Kitchen Synergy Ltd</p>
            <h1 className="max-w-xl text-4xl font-extrabold leading-[1.05] tracking-[-.04em] sm:text-6xl">Smarter Kitchen &amp; Home Essentials <span className="text-flicker-orange">for Everyday Living.</span></h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-white/85 sm:text-lg">Stylish, practical and affordable cookware, appliances, dining and storage essentials for modern homes.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/shop" className="inline-flex items-center gap-2 rounded-full bg-flicker-orange px-7 py-3.5 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26]">Shop now <Icon name="arrowRight" className="h-4 w-4" /></Link>
              {deals.products.length > 0
                ? <Link href="/shop?deals=1" className="inline-flex items-center gap-2 rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"><Icon name="tag" className="h-4 w-4" />Today&apos;s deals</Link>
                : categories.length > 0 && <Link href="#categories" className="rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">Explore categories</Link>}
            </div>
          </div>
          {spotlight?.slug && (
            <Link href={`/products/${spotlight.slug}`} className="group relative mx-auto block w-full max-w-sm overflow-hidden rounded-[28px] bg-white shadow-2xl ring-1 ring-white/20" aria-label={`Spotlight: ${spotlight.name}`}>
              <div className="relative aspect-[4/3.6] bg-flicker-cream"><ProductImage src={spotlight.image} alt={spotlight.imageAlt ?? spotlight.name} priority sizes="(max-width: 1024px) 90vw, 380px" className="transition duration-500 group-hover:scale-105" /></div>
              <div className="flex items-center justify-between gap-3 p-4">
                <div><p className="text-[11px] font-semibold uppercase tracking-[.16em] text-flicker-orange-deep">Spotlight</p><p className="line-clamp-1 font-semibold text-flicker-indigo">{spotlight.name}</p></div>
                <p className="shrink-0 font-bold text-flicker-indigo"><Price amount={spotlight.price} currency={spotlight.currency} /></p>
              </div>
            </Link>
          )}
        </div>
      </section>

      <section aria-label="Why shop with FLICKER" className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 py-6 sm:px-6 lg:grid-cols-4 lg:px-8">
        {TRUST.map(([icon, title, desc]) => (
          <div key={title} className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-stone-100">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-flicker-cream text-flicker-orange-deep"><Icon name={icon} /></span>
            <div><h2 className="text-sm font-semibold text-flicker-indigo">{title}</h2><p className="mt-0.5 text-xs leading-5 text-stone-500">{desc}</p></div>
          </div>
        ))}
      </section>

      {categories.length > 0 && (
        <section id="categories" aria-labelledby="cat-title" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-5 flex items-end justify-between"><h2 id="cat-title" className="text-2xl font-semibold tracking-tight text-flicker-indigo sm:text-3xl">Shop by category</h2><Link href="/shop" className="text-sm font-semibold text-flicker-indigo hover:underline">All products</Link></div>
          <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 lg:grid-cols-8">
            {categories.map((c) => (
              <li key={c.id} className="w-28 shrink-0 sm:w-auto">
                <Link href={`/shop?category=${c.slug}`} className="group block text-center">
                  <span className="relative mx-auto block aspect-square w-full overflow-hidden rounded-3xl bg-flicker-indigo ring-1 ring-stone-200 transition group-hover:ring-2 group-hover:ring-flicker-orange">
                    {c.image
                      // Category images may be any https:// address set in the Admin Portal, so a plain img is used.
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={c.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                      : <FlameMark className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 opacity-60" />}
                  </span>
                  <span className="mt-2 block text-sm font-semibold leading-tight text-flicker-indigo">{c.name}</span>
                  <span className="block text-[11px] text-stone-500">{c.productCount} item{c.productCount === 1 ? '' : 's'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ProductRail id="deals" icon="tag" eyebrow="Price drops" title="Deals" href="/shop?deals=1" products={deals.products} tone="accent" />
      <ProductRail id="featured" icon="sparkle" eyebrow="Hand-picked" title="Customer favourites" href="/shop" linkLabel="Shop all" products={featured.products} />
      <ProductRail id="new-arrivals" icon="box" eyebrow="Just in" title="New arrivals" href="/shop?new=1" products={fresh.products} tone="accent" />
      {categoryRails.map(({ c, products }) => (
        <ProductRail key={c.id} id={`cat-${c.slug}`} eyebrow="Category" title={c.name} href={`/shop?category=${c.slug}`} products={products} />
      ))}
      <ProductRail id="more" eyebrow="Keep exploring" title="More to discover" href="/shop?sort=newest" products={more.products} tone="accent" />

      {!hasProducts && (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-white p-10 text-center shadow-soft">
            {unavailable
              ? <p role="alert" className="font-semibold text-flicker-indigo">Products are temporarily unavailable. Please try again in a few minutes.</p>
              : <><p className="font-semibold text-flicker-indigo">New products are coming soon.</p><p className="mt-2 text-sm text-stone-600">Questions? Email <a href="mailto:contact@flickerkitchensyn.com" className="font-semibold text-flicker-indigo underline">contact@flickerkitchensyn.com</a>.</p></>}
          </div>
        </section>
      )}

      <section id="offers" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"><div className="overflow-hidden rounded-3xl bg-flicker-indigo px-7 py-12 text-center text-white sm:px-14 sm:py-16"><p className="text-xs font-semibold uppercase tracking-[.25em] text-flicker-orange">Make room for better living</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Good design belongs in every home.</h2><p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/75">Explore thoughtful kitchen and home essentials that bring ease, style and a little joy to your everyday.</p><Link href="/shop" className="mt-8 inline-flex rounded-full bg-flicker-cream px-7 py-3.5 text-sm font-semibold text-flicker-indigo hover:bg-flicker-orange hover:text-white">Discover FLICKER</Link></div></section>
    </main>
    <SiteFooter />
  </>;
}
