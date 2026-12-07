'use client';
import Link from 'next/link';
import { CurrencySwitcher } from './CurrencyProvider';
import { useState } from 'react';
import { useCart } from './CartProvider';

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/shop', label: 'Shop' },
  { href: '/#categories', label: 'Categories' },
  { href: '/shop?new=1', label: 'New Arrivals' },
  { href: '/#offers', label: 'Deals', accent: true },
];

export function DesktopNav() {
  return (
    <nav aria-label="Main" className="hidden items-center gap-8 text-sm font-medium text-stone-700 md:flex">
      {NAV.map((n) => (
        <Link key={n.label} href={n.href} className={n.accent ? 'text-flicker-orange-deep hover:text-flicker-indigo' : 'hover:text-flicker-indigo'}>{n.label}</Link>
      ))}
    </nav>
  );
}

export default function HeaderActions() {
  const { count, ready, wishlist } = useCart();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-center gap-4 text-flicker-indigo">
        <CurrencySwitcher />
        <Link href="/shop?search=1" aria-label="Search products" className="text-xl hover:text-flicker-orange-deep">⌕</Link>
        <Link href="/wishlist" aria-label={`Wishlist${ready && wishlist.length ? `, ${wishlist.length} saved` : ''}`} className="relative hidden text-lg hover:text-flicker-orange-deep sm:block">
          ♡{ready && wishlist.length > 0 && <span className="absolute -right-2 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-flicker-orange px-1 text-[10px] font-bold leading-none text-flicker-indigo">{wishlist.length}</span>}
        </Link>
        <Link href="/account" aria-label="Account" className="hidden text-lg hover:text-flicker-orange-deep sm:block">♙</Link>
        <Link href="/cart" aria-label={`Shopping bag, ${ready ? count : 0} item(s)`} className="relative text-xl hover:text-flicker-orange-deep">
          ♧<span className="absolute -right-2 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-flicker-orange px-1 text-[10px] font-bold leading-none text-flicker-indigo" data-testid="cart-count">{ready ? count : 0}</span>
        </Link>
        <button type="button" className="text-sm font-semibold md:hidden" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="absolute inset-x-0 top-full border-b border-stone-200 bg-flicker-cream px-4 py-3 md:hidden">
          {[...NAV, { href: '/wishlist', label: 'Wishlist' }, { href: '/account', label: 'Account' }].map((n) => (
            <Link key={n.label} href={n.href} onClick={() => setOpen(false)} className="block py-2 text-sm font-medium text-stone-700">{n.label}</Link>
          ))}
        </nav>
      )}
    </>
  );
}
