import Link from 'next/link';
import HeaderActions, { DesktopNav } from './HeaderActions';

export default function SiteHeader() {
  return (
    <>
      <div className="bg-flicker-green px-4 py-2 text-center text-[10px] font-medium tracking-[.18em] text-white sm:text-xs">WELCOME TO FLICKER · ELEVATE YOUR KITCHEN & HOME</div>
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-flicker-ivory/95 backdrop-blur">
        <div className="relative mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="leading-none text-flicker-green"><span className="block text-2xl font-black tracking-[-.07em] sm:text-3xl">FLICKER</span><span className="mt-1 block text-[8px] font-semibold tracking-[.28em]">KITCHEN SYNERGY LTD</span></Link>
          <DesktopNav />
          <HeaderActions />
        </div>
      </header>
    </>
  );
}
