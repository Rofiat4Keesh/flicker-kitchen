import Link from 'next/link';
import { getActiveCategories } from '@/lib/products';
import HeaderActions, { HeaderSearch } from './HeaderActions';
import { Icon } from './Icons';
import Logo from './Logo';

/**
 * Site header: service bar, logo + search + actions, and a category row. Categories are the
 * active categories with products, managed in the Admin Portal.
 */
export default async function SiteHeader() {
  const categories = (await getActiveCategories()).slice(0, 8);
  return (
    <>
      <a href="#main" className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-[70] focus-visible:rounded-full focus-visible:bg-white focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-flicker-indigo focus-visible:shadow">Skip to content</a>
      <div className="bg-flicker-indigo text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-6 px-4 py-2 text-[11px] font-medium sm:justify-between sm:px-6 lg:px-8">
          <p className="hidden items-center gap-2 sm:flex"><Icon name="truck" className="h-4 w-4 text-flicker-orange" /> Delivery across Nigeria · fee shown at checkout or confirmed by our team</p>
          <p className="flex items-center gap-4">
            <Link href="/track" className="hover:text-flicker-orange">Track order</Link>
            <span aria-hidden className="text-white/30">|</span>
            <a href="tel:+2349071291351" className="inline-flex items-center gap-1 hover:text-flicker-orange"><Icon name="phone" className="h-3.5 w-3.5" /> +234 907 129 1351</a>
          </p>
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-flicker-cream/95 backdrop-blur supports-[backdrop-filter]:bg-flicker-cream/85">
        <div className="relative mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6 lg:px-8">
          <Link href="/" aria-label="Flicker Kitchen Synergy Ltd, home" className="shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange"><Logo /></Link>
          <HeaderSearch className="hidden flex-1 md:flex" />
          <HeaderActions categories={categories} />
        </div>
        <nav aria-label="Shop categories" className="hidden border-t border-stone-200/70 md:block">
          <ul className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-1.5 text-sm font-medium text-stone-700 sm:px-6 lg:px-8">
            <li><Link href="/shop" className="block whitespace-nowrap rounded-full px-3 py-1.5 hover:bg-white hover:text-flicker-indigo">Shop all</Link></li>
            <li><Link href="/shop?new=1" className="block whitespace-nowrap rounded-full px-3 py-1.5 hover:bg-white hover:text-flicker-indigo">New arrivals</Link></li>
            <li><Link href="/shop?deals=1" className="flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 font-semibold text-flicker-orange-deep hover:bg-white"><Icon name="tag" className="h-4 w-4" />Deals</Link></li>
            {categories.length > 0 && <li aria-hidden className="mx-1 h-4 w-px bg-stone-300" />}
            {categories.map((c) => (
              <li key={c.id}><Link href={`/shop?category=${c.slug}`} className="block whitespace-nowrap rounded-full px-3 py-1.5 hover:bg-white hover:text-flicker-indigo">{c.name}</Link></li>
            ))}
          </ul>
        </nav>
      </header>
    </>
  );
}
