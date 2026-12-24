'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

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

function isActive(href: string, pathname: string, params: URLSearchParams) {
  const [path, query] = href.split('?');
  if (path === '/') return pathname === '/';
  if (!pathname.startsWith(path)) return false;
  if (path === '/shop') {
    // "Shop" is active on plain /shop; "New arrivals" / "Deals" only with their filter.
    const want = new URLSearchParams(query ?? '');
    if ([...want.keys()].length === 0) return !params.has('new') && !params.has('deals');
    return [...want.entries()].every(([k, v]) => params.get(k) === v);
  }
  return true;
}

/** Desktop main menu bar (Home, Shop, …, Contact), shown under the logo/search row from the md breakpoint. */
export default function MainNav() {
  const pathname = usePathname() || '/';
  const params = useSearchParams();
  return (
    <nav aria-label="Main" data-testid="main-nav" className="hidden border-t border-stone-200/80 md:block">
      <ul className="mx-auto flex max-w-7xl items-center gap-1 px-4 sm:px-6 lg:gap-2 lg:px-8">
        {MAIN_MENU.map(([href, label]) => {
          const active = isActive(href, pathname, params);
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
