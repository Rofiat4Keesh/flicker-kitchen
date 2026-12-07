import Image from 'next/image';
import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import { getStoreProducts } from '@/lib/products';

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
    <div className="bg-flicker-green px-4 py-2 text-center text-[10px] font-medium tracking-[.18em] text-white sm:text-xs">WELCOME TO FLICKER · ELEVATE YOUR KITCHEN & HOME</div>
    <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-flicker-ivory/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/" className="leading-none text-flicker-green"><span className="block text-2xl font-black tracking-[-.07em] sm:text-3xl">FLICKER</span><span className="mt-1 block text-[8px] font-semibold tracking-[.28em]">KITCHEN SYNERGY LTD</span></Link>
        <nav className="hidden items-center gap-8 text-sm font-medium text-stone-700 md:flex"><Link href="#home" className="hover:text-flicker-green">Home</Link><Link href="#categories" className="hover:text-flicker-green">Shop</Link><Link href="#categories" className="hover:text-flicker-green">Categories</Link><Link href="#new-arrivals" className="hover:text-flicker-green">New Arrivals</Link><Link href="#offers" className="text-flicker-terracotta">Deals</Link></nav>
        <div className="flex items-center gap-3 text-flicker-green"><button aria-label="Search" className="text-xl">⌕</button><button aria-label="Account" className="hidden text-lg sm:block">♙</button><button aria-label="Shopping bag" className="relative text-xl">♧<span className="absolute -right-2 -top-1 grid h-4 w-4 place-items-center rounded-full bg-flicker-gold text-[9px] text-white">0</span></button></div>
      </div>
    </header>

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

    <section id="categories" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"><div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-terracotta">Find your favourites</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-green sm:text-4xl">Shop by category</h2></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-green sm:block">View all categories →</Link></div><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{categories.map((category)=><Link href="/shop" key={category.name} className="group relative aspect-[.83] overflow-hidden rounded-2xl bg-stone-200"><Image src={category.image} alt={category.name} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105"/><div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent"/><div className="absolute bottom-0 p-4 text-white sm:p-5"><h3 className="text-base font-semibold sm:text-lg">{category.name}</h3><p className="mt-1 text-xs text-white/80">{category.sub}</p><span className="mt-3 inline-block text-xs font-semibold">Explore →</span></div></Link>)}</div></section>

    <section id="new-arrivals" className="bg-[#f0eee7] py-16"><div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><div className="mb-8 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-flicker-terracotta">A little something special</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-flicker-green sm:text-4xl">Customer favourites</h2><p className="mt-2 text-sm text-stone-500">Practical pieces with a considered point of view.</p></div><Link href="/shop" className="hidden text-sm font-semibold text-flicker-green sm:block">Shop all products →</Link></div><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{products.map(product=><ProductCard key={product.id} product={product}/>)}</div></div></section>

    <section id="offers" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"><div className="overflow-hidden rounded-3xl bg-flicker-green px-7 py-12 text-center text-white sm:px-14 sm:py-16"><p className="text-xs font-semibold uppercase tracking-[.25em] text-flicker-gold">Make room for better living</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Good design belongs in every home.</h2><p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/75">Explore thoughtful kitchen and home essentials that bring ease, style and a little joy to your everyday.</p><Link href="/shop" className="mt-8 inline-flex rounded-full bg-flicker-ivory px-7 py-3.5 text-sm font-semibold text-flicker-green hover:bg-flicker-gold hover:text-white">Discover FLICKER</Link></div></section>

    <footer className="bg-[#102d24] text-white"><div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8"><div><div className="text-3xl font-black tracking-[-.07em]">FLICKER</div><p className="mt-2 text-[9px] tracking-[.25em] text-white/70">KITCHEN SYNERGY LTD</p><p className="mt-5 max-w-xs text-sm leading-6 text-white/65">Stylish, practical and affordable essentials for your kitchen and home.</p></div><div><h3 className="font-semibold">Explore</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/shop">Shop all</Link></li><li><Link href="#categories">Categories</Link></li><li><Link href="#new-arrivals">New arrivals</Link></li><li><Link href="#offers">Offers</Link></li></ul></div><div><h3 className="font-semibold">Customer care</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/contact">Contact us</Link></li><li><Link href="/shipping">Shipping information</Link></li><li><Link href="/returns">Returns & refunds</Link></li><li><Link href="/faq">FAQs</Link></li></ul></div><div><h3 className="font-semibold">Get in touch</h3><p className="mt-4 text-sm leading-7 text-white/65">contact@flickerkitchensyn.com<br/>+234 907 129 1351<br/>Kubwa, Abuja, Nigeria</p></div></div><div className="border-t border-white/10 px-4 py-5 text-center text-xs text-white/50">© {new Date().getFullYear()} FLICKER KITCHEN SYNERGY LTD. All rights reserved.</div></footer>
  </main>;
}
