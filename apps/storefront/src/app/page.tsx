import Image from 'next/image';
import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { getStoreProducts, slugify } from '@/lib/products';

// Rendered per request so changes made in the Admin Portal appear immediately.
export const dynamic = 'force-dynamic';

const categories = [
  { name: 'Cookware & Bakeware', sub: 'Cook, bake and create', image: 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=900&q=85' },
  { name: 'Kitchen Appliances', sub: 'Smart everyday cooking', image: 'https://images.unsplash.com/photo-1585515320310-259814833e62?auto=format&fit=crop&w=900&q=85' },
  { name: 'Dining & Serveware', sub: 'Make every meal special', image: 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=85' },
  { name: 'Storage & Organisation', sub: 'A place for everything', image: 'https://images.unsplash.com/photo-1603199506016-b9a594b593c0?auto=format&fit=crop&w=900&q=85' },
];

export default async function HomePage() {
  const { products } = await getStoreProducts({ limit: 4 });
  return <main>
    <SiteHeader />

    <section id="home" className="relative isolate min-h-[560px] overflow-hidden bg-[#d8d1c2] sm:min-h-[640px]">
      <Image src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=2200&q=90" alt="" fill priority sizes="100vw" className="-z-20 object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#142c24]/85 via-[#142c24]/55 to-transparent" />
      <div className="mx-auto flex min-h-[560px] max-w-7xl items-center px-6 py-20 sm:min-h-[640px] lg:px-8">
        <div className="max-w-2xl text-white"><p className="mb-5 text-xs font-semibold uppercase tracking-[.28em] text-[#e7c58b]">Thoughtful finds for modern living</p><h1 className="max-w-xl text-5xl font-semibold leading-[1.06] tracking-[-.045em] sm:text-6xl lg:text-7xl">Elevate Your <span className="font-serif italic font-normal">Kitchen</span> & Home.</h1><p className="mt-6 max-w-lg text-base leading-7 text-white/85 sm:text-lg">Discover stylish, practical and affordable essentials designed to make everyday living more beautiful.</p><div className="mt-9 flex flex-wrap gap-3"><Link href="#new-arrivals" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-flicker-green transition hover:bg-flicker-gold hover:text-white">Shop now <span aria-hidden>→</span></Link><Link href="#categories" className="rounded-full border border-white/70 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">Explore collections</Link></div></div>
      </div>
      <div className="absolute bottom-6 right-6 hidden rounded-full border border-white/40 px-4 py-2 text-[10px] uppercase tracking-[.2em] text-white/90 md:block">Style · Function · Everyday living</div>
    </section>

    <section className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-4 py-8 sm:grid-cols-3 sm:px-6 lg:px-8">
      {[['✧','Thoughtfully selected','Useful finds for everyday living'],['⌂','Style meets function','Beautiful products that work hard'],['♡','Here to help','Support when you need us']].map(([icon,title,desc])=><div key={title} className="flex items-center gap-4 rounded-2xl bg-white p-5"><span className="text-2xl text-flicker-gold">{icon}</span><div><h2 className="text-sm font-semibold text-flicker-green">{title}</h2><p className="mt-1 text-xs text-stone-500">{desc}</p></div></div>)}
    </section>

    <section id="categories" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"><div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-terracotta">Find your favourites</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-green sm:text-4xl">Shop by category</h2></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-green sm:block">View all categories →</Link></div><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{categories.map((category)=><Link href={`/shop?category=${slugify(category.name)}`} key={category.name} className="group relative aspect-[.83] overflow-hidden rounded-2xl bg-stone-200"><Image src={category.image} alt={category.name} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105"/><div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent"/><div className="absolute bottom-0 p-4 text-white sm:p-5"><h3 className="text-base font-semibold sm:text-lg">{category.name}</h3><p className="mt-1 text-xs text-white/80">{category.sub}</p><span className="mt-3 inline-block text-xs font-semibold">Explore →</span></div></Link>)}</div></section>

    <section id="new-arrivals" className="bg-[#f0eee7] py-16"><div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-terracotta">A little something special</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-green sm:text-4xl">Customer favourites</h2><p className="mt-2 text-sm text-stone-500">Practical pieces with a considered point of view.</p></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-green sm:block">Shop all products →</Link></div><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div></div></section>

    <section id="offers" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"><div className="overflow-hidden rounded-3xl bg-flicker-green px-7 py-12 text-center text-white sm:px-14 sm:py-16"><p className="text-xs font-semibold uppercase tracking-[.25em] text-flicker-gold">Make room for better living</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Good design belongs in every home.</h2><p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/75">Explore thoughtful kitchen and home essentials that bring ease, style and a little joy to your everyday.</p><Link href="/shop" className="mt-8 inline-flex rounded-full bg-flicker-ivory px-7 py-3.5 text-sm font-semibold text-flicker-green hover:bg-flicker-gold hover:text-white">Discover FLICKER</Link></div></section>

    <SiteFooter />
  </main>;
}
