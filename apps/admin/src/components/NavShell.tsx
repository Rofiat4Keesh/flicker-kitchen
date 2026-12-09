'use client';
import Logo from './Logo';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import LogoutButton from './LogoutButton';

export type NavItem = { href: string; label: string };

/** Sections of the sidebar, in order. Items the signed-in role cannot use are already filtered out. */
const GROUPS: { label: string; hrefs: string[] }[] = [
  { label: 'Main', hrefs: ['/', '/notifications', '/orders', '/products', '/categories', '/inventory', '/customers', '/reviews'] },
  { label: 'Money', hrefs: ['/payments', '/reports', '/currency'] },
  { label: 'Team & Access', hrefs: ['/users', '/access-control', '/audit'] },
  { label: 'System', hrefs: ['/system-health', '/emails', '/integrations', '/settings'] },
  { label: 'More', hrefs: ['/shipping', '/suppliers', '/cj', '/policies', '/cookies'] },
];

const ICONS: Record<string, string> = {
  '/notifications': 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  '/payments': 'M2 6h20v12H2zM2 10h20M6 15h4',
  '/reports': 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  '/access-control': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4',
  '/system-health': 'M3 12h4l3-8 4 16 3-8h4',
  '/emails': 'M3 5h18v14H3zM3 6l9 7 9-7',
  '/cj': 'M21 16V8l-9-5-9 5v8l9 5 9-5zM3.3 7L12 12l8.7-5M12 12v9M16.5 9.4L7.5 4.2',
  '/integrations': 'M9 7V3M15 7V3M7 7h10v4a5 5 0 01-10 0V7zM12 16v5',
  '/': 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  '/orders': 'M6 7h12l-1 13H7L6 7zM9 7a3 3 0 016 0',
  '/customers': 'M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6zM20 19v-1a3 3 0 00-2-2.8M17 5.2a3 3 0 010 5.6',
  '/reviews': 'M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.3 9.2l6.1-.6L12 3z',
  '/products': 'M20 7l-8-4-8 4v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',
  '/categories': 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  '/inventory': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  '/shipping': 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  '/suppliers': 'M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6',
  '/currency': 'M12 3v18M17 7.5C17 5.6 14.8 4.5 12 4.5S7 5.6 7 7.5 9.2 10.5 12 11s5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3',
  '/policies': 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  '/cookies': 'M12 3a9 9 0 109 9 4 4 0 01-4-4 4 4 0 01-5-5zM9 11h.01M14 15h.01M9 16h.01',
  '/users': 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-1a6 6 0 0112 0v1M19 8v6M22 11h-6',
  '/audit': 'M12 8v4l3 2M21 12a9 9 0 11-3-6.7M21 4v4h-4',
  '/settings': 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
};

function NavIcon({ href }: { href: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[href] ?? 'M5 12h14'} />
    </svg>
  );
}

function Brand() {
  return (
    <Link href="/" className="block rounded leading-none text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange">
      <Logo tone="light" size="sm" subtitle="ADMIN PORTAL" />
    </Link>
  );
}

export default function NavShell({ items, user, children }: { items: NavItem[]; user: { name: string; email: string; roleLabel: string }; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [open]);
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
  const byHref = new Map(items.map((i) => [i.href, i]));
  const grouped = GROUPS.map((g) => ({ label: g.label, items: g.hrefs.map((h) => byHref.get(h)).filter((i): i is NavItem => !!i) })).filter((g) => g.items.length);
  const ungrouped = items.filter((i) => !GROUPS.some((g) => g.hrefs.includes(i.href)));
  if (ungrouped.length) {
    const more = grouped.find((g) => g.label === 'More');
    if (more) more.items.push(...ungrouped);
    else grouped.push({ label: 'More', items: ungrouped });
  }

  const nav = (
    <nav aria-label="Admin sections" className="space-y-5">
      {grouped.map((g) => (
        <div key={g.label}>
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[.2em] text-white/45">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange ${
                      active ? 'bg-white text-flicker-indigo shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className={active ? 'text-flicker-orange-deep' : 'text-white/60 group-hover:text-white'}><NavIcon href={item.href} /></span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const userBox = (
    <div className="border-t border-white/15 pt-4 text-sm text-white">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-flicker-orange font-semibold text-flicker-indigo">{user.name.trim().charAt(0).toUpperCase() || '?'}</span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.name}</p>
          <p className="truncate text-xs text-white/70">{user.email}</p>
        </div>
      </div>
      <p className="mt-2 text-[10px] font-semibold uppercase tracking-[.18em] text-flicker-orange">{user.roleLabel}</p>
      <div className="mt-3 flex gap-2">
        <Link href="/account" className="fk-btn flex-1 justify-center border border-white/30 text-white hover:bg-white/10">Account</Link>
        <LogoutButton className="fk-btn flex-1 justify-center bg-white text-flicker-indigo hover:bg-flicker-orange hover:text-flicker-indigo" />
      </div>
    </div>
  );

  // The shop lives outside the Admin Portal's /admin base path, so a plain link is used.
  const shopLink = (
    <a href="/" target="_blank" rel="noopener" className="mt-3 flex items-center justify-between rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange">
      View shop <span aria-hidden="true">↗</span><span className="sr-only">(opens in a new tab)</span>
    </a>
  );

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-50 focus-visible:rounded-full focus-visible:bg-white focus-visible:px-4 focus-visible:py-2 focus-visible:text-flicker-indigo">
        Skip to content
      </a>
      {/* Desktop: full-height sidebar; only the link list scrolls, so the account box is always visible. */}
      <aside className="hidden w-64 shrink-0 flex-col bg-flicker-indigo lg:sticky lg:top-0 lg:flex lg:h-screen" data-testid="admin-sidebar">
        <div className="shrink-0 px-5 pb-2 pt-5"><Brand />{shopLink}</div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-4 [scrollbar-color:rgba(255,255,255,.25)_transparent] [scrollbar-width:thin]">{nav}</div>
        <div className="shrink-0 px-5 pb-5">{userBox}</div>
      </aside>
      {/* Mobile and tablet: top bar with a slide-in drawer. */}
      <div className="sticky top-0 z-30 flex items-center justify-between bg-flicker-indigo px-4 py-3 lg:hidden">
        <Brand />
        <button type="button" className="fk-btn border border-white/30 text-white" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" className="mr-1.5 h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          Menu
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <button type="button" tabIndex={-1} aria-label="Close menu" className="absolute inset-0 bg-black/45" onClick={() => setOpen(false)} />
          <div id="mobile-nav" className="absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col bg-flicker-indigo shadow-2xl">
            <div className="flex shrink-0 items-center justify-between px-5 pt-5">
              <Brand />
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className="shrink-0 px-5">{shopLink}</div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-4">{nav}</div>
            <div className="shrink-0 px-5 pb-5">{userBox}</div>
          </div>
        </div>
      )}
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
