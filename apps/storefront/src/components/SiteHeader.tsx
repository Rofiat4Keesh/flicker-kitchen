import Logo from './Logo';
import Link from 'next/link';
import HeaderActions, { DesktopNav } from './HeaderActions';

export default function SiteHeader() {
  return (
    <>
      <div className="bg-flicker-indigo px-4 py-2 text-center text-[10px] font-medium tracking-[.18em] text-white sm:text-xs">MODERN LIVING · EVERYDAY CONVENIENCE · QUALITY ESSENTIALS</div>
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-flicker-cream/95 backdrop-blur">
        <div className="relative mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="Flicker Kitchen Synergy Ltd, home" className="rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange"><Logo /></Link>
          <DesktopNav />
          <HeaderActions />
        </div>
      </header>
    </>
  );
}
