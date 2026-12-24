'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCart } from './CartProvider';
import { CurrencySwitcher } from './CurrencyProvider';
import { Icon, type IconName } from './Icons';

type Cat = { id: string; name: string; slug: string };

/** Product search box (submits to /shop?q=…). */
export function HeaderSearch({ className = '', autoFocus = false, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      className={`items-center ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim().slice(0, 100);
        router.push(term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
        onDone?.();
      }}
    >
      <label className="relative flex w-full items-center">
        <span className="sr-only">Search products</span>
        <Icon name="search" className="pointer-events-none absolute left-4 h-4 w-4 text-stone-500" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus={autoFocus}
          placeholder="Search kettles, cookware, storage…"
          className="h-11 w-full rounded-full border border-stone-300 bg-white pl-10 pr-24 text-sm placeholder:text-stone-400 focus:border-flicker-indigo focus:outline-none focus:ring-2 focus:ring-flicker-indigo/20"
        />
        <button type="submit" className="absolute right-1.5 h-8 rounded-full bg-flicker-indigo px-4 text-xs font-semibold text-white hover:bg-flicker-indigo-dark">Search</button>
      </label>
    </form>
  );
}

function ActionLink({ href, icon, label, tooltip, badge, testId, className = '' }: { href: string; icon: IconName; label: string; tooltip: string; badge?: number; testId?: string; className?: string }) {
  return (
    <Link href={href} aria-label={label} data-tooltip={tooltip} className={`fk-tip relative grid h-10 w-10 place-items-center rounded-full text-flicker-indigo transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange ${className}`}>
      <Icon name={icon} className="h-[22px] w-[22px]" />
      {badge !== undefined && (
        <span data-testid={testId} className={`absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold leading-none ${badge > 0 ? 'bg-flicker-orange text-flicker-indigo' : 'bg-flicker-grey text-stone-600'}`}>{badge > 99 ? '99+' : badge}</span>
      )}
    </Link>
  );
}

export default function HeaderActions({ categories = [] }: { categories?: Cat[] }) {
  const { count, ready, wishlist } = useCart();
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pathname = usePathname();
  const drawerRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(false); setSearchOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [open]);
  const saved = ready ? wishlist.length : 0;
  const items = ready ? count : 0;
  return (
    <>
      <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
        <CurrencySwitcher className="mr-1 hidden sm:block" />
        <button type="button" aria-label="Search products" aria-expanded={searchOpen} data-tooltip="Search" onClick={() => setSearchOpen((v) => !v)} className="fk-tip grid h-10 w-10 place-items-center rounded-full text-flicker-indigo hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange md:hidden">
          <Icon name={searchOpen ? 'close' : 'search'} className="h-[22px] w-[22px]" />
        </button>
        <ActionLink href="/account" icon="user" label="Your account" tooltip="Account" className="hidden sm:grid" />
        <ActionLink href="/wishlist" icon={saved > 0 ? 'heartFilled' : 'heart'} label={`Wishlist${saved ? `, ${saved} saved` : ''}`} tooltip="Wishlist" badge={saved > 0 ? saved : undefined} testId="wishlist-count" className="hidden sm:grid" />
        <ActionLink href="/cart" icon="bag" label={`Basket, ${items} item${items === 1 ? '' : 's'}`} tooltip="Basket" badge={items} testId="cart-count" />
        <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-flicker-indigo hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange md:hidden" aria-label="Open menu" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(true)}>
          <Icon name="menu" className="h-6 w-6" />
        </button>
      </div>
      {searchOpen && (
        <div className="absolute inset-x-0 top-full border-b border-stone-200 bg-flicker-cream px-4 py-3 md:hidden">
          <HeaderSearch className="flex" autoFocus onDone={() => setSearchOpen(false)} />
        </div>
      )}
      {/* Portal: the sticky header uses backdrop-blur, which would trap a fixed drawer inside it. */}
      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" tabIndex={-1} className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div ref={drawerRef} id="mobile-menu" className="absolute inset-y-0 right-0 flex w-[min(22rem,88vw)] flex-col overflow-y-auto bg-flicker-cream shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
              <p className="font-heading text-lg font-bold text-flicker-indigo">Menu</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white"><Icon name="close" className="h-6 w-6" /></button>
            </div>
            <nav aria-label="Main" className="flex-1 px-3 py-3 text-[15px]">
              {([
                ['/', 'home', 'Home'], ['/shop', 'box', 'Shop all'], ['/shop?new=1', 'sparkle', 'New arrivals'], ['/shop?deals=1', 'tag', 'Deals'],
                ['/about', 'info', 'About us'], ['/contact', 'mail', 'Contact'],
                ['/account', 'user', 'Account'], ['/wishlist', 'heart', `Wishlist${saved ? ` (${saved})` : ''}`], ['/cart', 'bag', `Basket (${items})`], ['/track', 'truck', 'Track order'],
              ] as [string, IconName, string][]).map(([href, icon, label]) => (
                <Link key={href} href={href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium text-stone-800 hover:bg-white">
                  <Icon name={icon} className="h-5 w-5 text-flicker-indigo" />{label}
                </Link>
              ))}
              {categories.length > 0 && (
                <>
                  <p className="mt-4 px-3 text-xs font-semibold uppercase tracking-[.16em] text-stone-500">Categories</p>
                  {categories.map((c) => (
                    <Link key={c.id} href={`/shop?category=${c.slug}`} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-stone-700 hover:bg-white">{c.name}</Link>
                  ))}
                </>
              )}
            </nav>
            <div className="border-t border-stone-200 px-5 py-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-stone-500">Currency</p>
              <CurrencySwitcher />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
