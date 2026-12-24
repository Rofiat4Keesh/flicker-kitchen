'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Main menu links, shared by the desktop menu bar and the mobile drawer. */
export const MAIN_MENU: [string, string][] = [
  ['/', 'Home'],
  ['/shop', 'Shop'],
  ['/shop?new=1', 'New arrivals'],
  ['/shop?deals=1', 'Deals'],
  ['/about', 'About us'],
  ['/contact', 'Contact'],
  ['/track', 'Track order'],
];

/** Active by path only (no search params), so the menu renders on the server with the rest of the page. */
function isActive(href: string, pathname: string) {
  const path = href.split('?')[0];
  if (href.includes('?')) return false; // "New arrivals" / "Deals" are filters of Shop
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`) || (path === '/shop' && pathname.startsWith('/products/'));
}

/** Desktop main menu bar (Home, Shop, …, Contact), shown under the logo/search row from the md breakpoint. */
export default function MainNav() {
  const pathname = usePathname() || '/';
  return (
    <nav aria-label="Main" data-testid="main-nav" className="hidden border-t border-stone-200/80 md:block">
      <ul className="mx-auto flex max-w-7xl items-center gap-1 px-4 sm:px-6 lg:gap-2 lg:px-8">
        {MAIN_MENU.map(([href, label]) => {
          const active = isActive(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`relative block px-3 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange ${active ? 'text-flicker-indigo after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-flicker-orange' : 'text-stone-600 hover:text-flicker-indigo'}`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
