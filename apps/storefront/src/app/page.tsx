import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { FlameMark } from '@/components/Logo';
import { getHomeCategories, getStoreProducts } from '@/lib/products';
import { jsonLd, SITE_URL } from '@/lib/site';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';
export const metadata = { alternates: { canonical: '/' } };

export default async function HomePage() {
  const [{ products, source }, categories] = await Promise.all([getStoreProducts({ limit: 4 }), getHomeCategories()]);
  const orgLd = {
    '@context': 'https://schema.org', '@type': 'Organization', name: 'FLICKER KITCHEN SYNERGY LTD.', url: SITE_URL,
    email: 'contact@flickerkitchensyn.com', telephone: '+2349071291351',
    address: { '@type': 'PostalAddress', addressLocality: 'Kubwa, Abuja', addressCountry: 'NG' },
  };
  return <main>
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(orgLd)} />
    <SiteHeader />

    <section id="home" className="relative isolate min-h-[560px] overflow-hidden bg-flicker-indigo sm:min-h-[640px]">
      <div aria-hidden className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_80%_30%,rgba(255,122,0,.28),transparent_45%),linear-gradient(120deg,#0A2230,#0F2F42_55%,#163E55)]" />
      <FlameMark className="pointer-events-none absolute -right-16 top-1/2 -z-10 hidden h-[520px] w-[520px] -translate-y-1/2 opacity-15 md:block" />
      <div className="mx-auto flex min-h-[560px] max-w-7xl items-center px-6 py-20 sm:min-h-[640px] lg:px-8">
        <div className="max-w-2xl text-white"><p className="mb-5 text-xs font-semibold uppercase tracking-[.28em] text-[#FFB366]">Flicker Kitchen Synergy Ltd</p><h1 className="max-w-xl text-5xl font-extrabold leading-[1.06] tracking-[-.04em] sm:text-6xl lg:text-7xl">Smarter Kitchen &amp; Home Essentials <span className="text-flicker-orange">for Everyday Living.</span></h1><p className="mt-6 max-w-lg text-base leading-7 text-white/85 sm:text-lg">Stylish, practical and affordable cookware, appliances, dining and storage essentials for modern homes.</p><div className="mt-9 flex flex-wrap gap-3"><Link href="/shop" className="rounded-full bg-flicker-orange px-7 py-3.5 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26]">Shop now <span aria-hidden>→</span></Link><Link href={categories.length > 0 ? '#categories' : '/shop'} className="rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">Explore collections</Link></div></div>
      </div>
      <div className="absolute bottom-6 right-6 hidden rounded-full border border-white/40 px-4 py-2 text-[10px] uppercase tracking-[.2em] text-white/90 md:block">Style · Function · Everyday living</div>
    </section>

    <section className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-4 py-8 sm:grid-cols-3 sm:px-6 lg:px-8">
      {[['✧','Thoughtfully selected','Useful kitchen and home finds'],['₦','Prices in Naira','Shown clearly on every product'],['☎','Responsive support','+234 907 129 1351 · contact@flickerkitchensyn.com']].map(([icon,title,desc])=><div key={title} className="flex items-center gap-4 rounded-2xl bg-white p-5"><span className="text-2xl text-flicker-orange">{icon}</span><div><h2 className="text-sm font-semibold text-flicker-indigo">{title}</h2><p className="mt-1 text-xs text-stone-500">{desc}</p></div></div>)}
    </section>

    {categories.length > 0 && (
      <section id="categories" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-orange-deep">Find your favourites</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-indigo sm:text-4xl">Shop by category</h2></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-indigo sm:block">Shop all →</Link></div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {categories.map((category) => (
            <Link href={`/shop?category=${category.slug}`} key={category.id} className="group relative aspect-[.83] overflow-hidden rounded-2xl bg-flicker-indigo">
              {category.image ? (
                // Category images may be any https:// address set in the Admin Portal, so a plain img is used.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={category.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
              ) : (
                <FlameMark className="absolute left-1/2 top-1/3 h-24 w-24 -translate-x-1/2 -translate-y-1/2 opacity-40" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <div className="absolute bottom-0 p-4 text-white sm:p-5"><h3 className="text-base font-semibold sm:text-lg">{category.name}</h3>{category.description && <p className="mt-1 line-clamp-2 text-xs text-white/80">{category.description}</p>}<span className="mt-3 inline-block text-xs font-semibold">Explore →</span></div>
            </Link>
          ))}
        </div>
      </section>
    )}

    <section id="new-arrivals" className="bg-white/60 py-16"><div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-orange-deep">A little something special</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-indigo sm:text-4xl">Customer favourites</h2><p className="mt-2 text-sm text-stone-500">Practical pieces with a considered point of view.</p></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-indigo sm:block">Shop all products →</Link></div>{products.length > 0 ? <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div> : <div className="rounded-2xl bg-white p-10 text-center shadow-soft">{source === 'unavailable' ? <p role="alert" className="font-semibold text-flicker-indigo">Products are temporarily unavailable. Please try again in a few minutes.</p> : <><p className="font-semibold text-flicker-indigo">New products are coming soon.</p><p className="mt-2 text-sm text-stone-600">Questions? Email <a href="mailto:contact@flickerkitchensyn.com" className="font-semibold text-flicker-indigo underline">contact@flickerkitchensyn.com</a>.</p></>}</div>}</div></section>

    <section id="offers" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"><div className="overflow-hidden rounded-3xl bg-flicker-indigo px-7 py-12 text-center text-white sm:px-14 sm:py-16"><p className="text-xs font-semibold uppercase tracking-[.25em] text-flicker-orange">Make room for better living</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Good design belongs in every home.</h2><p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/75">Explore thoughtful kitchen and home essentials that bring ease, style and a little joy to your everyday.</p><Link href="/shop" className="mt-8 inline-flex rounded-full bg-flicker-cream px-7 py-3.5 text-sm font-semibold text-flicker-indigo hover:bg-flicker-orange hover:text-white">Discover FLICKER</Link></div></section>

    <SiteFooter />
  </main>;
}
