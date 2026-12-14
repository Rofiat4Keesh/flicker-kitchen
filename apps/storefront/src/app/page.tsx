import Image from 'next/image';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/Icons';
import { FlameMark } from '@/components/Logo';
import { placeholderImage } from '@/lib/placeholders';
import ProductRail from '@/components/ProductRail';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { getHomeCategories, getStoreProducts } from '@/lib/products';
import { jsonLd, SITE_URL } from '@/lib/site';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';
export const metadata = { alternates: { canonical: '/' } };

const TRUST: [IconName, string, string][] = [
  ['globe', 'Worldwide shipping', 'Across Nigeria and abroad. Fee shown at checkout or confirmed before you pay'],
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
    getHomeCategories(200), // every active category: this grid is the main way to browse categories
  ]);
  const shown = new Set([...featured.products, ...deals.products, ...fresh.products].map((p) => p.id));
  const more = await getStoreProducts({ sort: 'newest', limit: 8, excludeIds: [...shown] });
  const unavailable = featured.source === 'unavailable';
  const hasProducts = shown.size + more.products.length > 0;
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
      <section id="home" aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-flicker-indigo">
        <FlameMark className="pointer-events-none absolute -left-24 bottom-[-6rem] -z-10 h-[420px] w-[420px] opacity-[.07]" />
        {/* Full-width hero background: the brand photograph (supplied by FLICKER, December 2026) is always
            shown whole, never cropped, so the woman, the branded apron, the orange pot and the flowers stay
            visible. Up to 1279 px it spans the full width and fades into the brand indigo behind the text;
            from 1280 px it fills the full height of the hero, bleeding to the right edge and blending into
            the indigo where the headline and buttons sit (the photo has no empty area to put text on). The
            hero height is set so the photo (width = height x 678/327) starts just right of the 28rem text
            column: text ends at 50vw - 160px inside the 80rem container, so photo width = 50vw + 136px. */}
        <div className="relative aspect-[678/327] w-full xl:absolute xl:inset-y-0 xl:right-0 xl:w-auto" data-testid="hero-photo">
          <Image src="/images/hero-photo.webp" alt="Smiling cook in a FLICKER apron leaning on a kitchen counter between an orange casserole pot and a vase of white flowers with wooden utensils and lemons" fill priority sizes="(min-width: 1280px) 70vw, 100vw" className="object-cover" />
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[14%] bg-gradient-to-t from-flicker-indigo to-transparent xl:inset-x-auto xl:inset-y-0 xl:left-0 xl:h-full xl:w-[4%] xl:bg-gradient-to-r" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pb-10 pt-4 sm:pb-12 sm:pt-6 lg:px-8 xl:flex xl:min-h-[min(calc((50vw_+_136px)_*_327_/_678),40rem)] xl:items-center xl:py-10">
          <div className="max-w-3xl text-white xl:max-w-[28rem]">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[.28em] text-[#FFB366]">Flicker Kitchen Synergy Ltd</p>
            <h1 id="hero-title" className="text-4xl font-extrabold leading-[1.05] tracking-[-.04em] [text-wrap:balance] sm:text-6xl xl:text-[clamp(2.4rem,2.7vw,3rem)]">Smarter Kitchen &amp; Home Essentials <span className="text-flicker-orange">for Everyday Living.</span></h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg xl:max-w-md">Stylish, practical and affordable cookware, appliances, dining and storage essentials for modern homes.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/shop" className="inline-flex items-center gap-2 rounded-full bg-flicker-orange px-7 py-3.5 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26]">Shop now <Icon name="arrowRight" className="h-4 w-4" /></Link>
              {deals.products.length > 0
                ? <Link href="/shop?deals=1" className="inline-flex items-center gap-2 rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"><Icon name="tag" className="h-4 w-4" />Today&apos;s deals</Link>
                : categories.length > 0 && <Link href="#categories" className="rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">Explore categories</Link>}
            </div>
          </div>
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
          <div className="mb-6 flex items-end justify-between gap-4"><h2 id="cat-title" className="text-2xl font-semibold tracking-tight text-flicker-indigo sm:text-3xl">Shop by Category</h2><Link href="/shop" className="shrink-0 text-sm font-semibold text-flicker-indigo hover:underline">All products</Link></div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6" data-testid="category-grid">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/shop?category=${c.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl bg-white ring-1 ring-stone-200/80 transition duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:ring-flicker-orange/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                  <span className="relative block aspect-square w-full overflow-hidden bg-flicker-indigo">
                    {/* Category images may be any https:// address set in the Admin Portal, so a plain img is used. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.image ?? placeholderImage(c.name)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                  </span>
                  <span className="flex flex-1 flex-col justify-between gap-1 px-3 py-3 sm:px-4">
                    <span className="line-clamp-2 text-sm font-semibold leading-snug text-flicker-indigo [overflow-wrap:anywhere]" title={c.name}>{c.name}</span>
                    <span className="flex items-center justify-between text-[11px] text-stone-500">{c.productCount} item{c.productCount === 1 ? '' : 's'}<Icon name="arrowRight" className="h-3.5 w-3.5 text-flicker-orange-deep transition group-hover:translate-x-0.5" /></span>
                  </span>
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
