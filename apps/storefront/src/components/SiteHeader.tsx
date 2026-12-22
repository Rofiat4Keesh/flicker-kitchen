import Link from 'next/link';
import { getActiveCategories } from '@/lib/products';
import HeaderActions, { HeaderSearch } from './HeaderActions';
import { Icon } from './Icons';
import Logo from './Logo';

/**
 * Site header: service strip (worldwide shipping, secure order handling, delivery tracking), then logo +
 * search + actions. Categories (active ones with products, managed in the Admin Portal) are in the mobile
 * menu, in the homepage's "Shop by Category" image grid, and as filters on the shop page.
 */
export default async function SiteHeader() {
  const categories = await getActiveCategories();
  return (
    <>
      <a href="#main" className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-[70] focus-visible:rounded-full focus-visible:bg-white focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-flicker-indigo focus-visible:shadow">Skip to content</a>
      <div className="bg-flicker-indigo text-white" data-testid="service-strip">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-2 py-2 sm:px-6 lg:px-8">
          <ul className="grid flex-1 grid-cols-3 gap-1 text-center text-[10px] font-semibold uppercase leading-tight tracking-[0.08em] sm:text-[11px]">
            <li className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2"><Icon name="globe" className="h-4 w-4 shrink-0 text-flicker-orange" />Worldwide Shipping</li>
            <li className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2 sm:border-x sm:border-white/15"><Icon name="shield" className="h-4 w-4 shrink-0 text-flicker-orange" />Secure Order Handling</li>
            <li><Link href="/track" className="flex flex-col items-center justify-center gap-1 rounded transition hover:text-flicker-orange focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange sm:flex-row sm:gap-2"><Icon name="truck" className="h-4 w-4 shrink-0 text-flicker-orange" />Delivery Tracking</Link></li>
          </ul>
          <a href="tel:+2349071291351" className="hidden shrink-0 items-center gap-1 border-l border-white/15 pl-4 text-[11px] font-medium hover:text-flicker-orange lg:inline-flex"><Icon name="phone" className="h-3.5 w-3.5" /> +234 907 129 1351</a>
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-flicker-cream/95 backdrop-blur supports-[backdrop-filter]:bg-flicker-cream/85">
        <div className="relative mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6 lg:px-8">
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Link href="/" aria-label="Flicker Kitchen, home" className="shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange"><Logo /></Link>
            {/* Company registration number (CAC), shown on every page at every screen width. */}
            <p data-testid="company-rc" className="flex flex-col border-l border-stone-300 pl-2 leading-none text-flicker-indigo sm:pl-3" title="Flicker Kitchen Synergy Ltd., company registration number RC 9414504">
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-stone-500 sm:text-[10px]">Reg. no.</span>
              <span className="mt-1 whitespace-nowrap text-[11px] font-bold tracking-[0.04em] sm:text-xs">RC 9414504</span>
            </p>
          </div>
          <HeaderSearch className="hidden flex-1 md:flex" />
          <HeaderActions categories={categories} />
        </div>
      </header>
    </>
  );
}
