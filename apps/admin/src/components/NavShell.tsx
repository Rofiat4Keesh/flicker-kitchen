'use client';
import Logo from './Logo';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import LogoutButton from './LogoutButton';

export type NavItem = { href: string; label: string };

function Brand() {
  return (
    <Link href="/" className="block leading-none text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange rounded">
      <Logo tone="light" size="sm" subtitle="ADMIN PORTAL" />
    </Link>
  );
}

export default function NavShell({ items, user, children }: { items: NavItem[]; user: { name: string; email: string; roleLabel: string }; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));

  const nav = (
    <nav aria-label="Admin sections" className="mt-8 space-y-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? 'page' : undefined}
          className={`block rounded-xl px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange ${
            isActive(item.href) ? 'bg-white text-flicker-indigo' : 'text-white/80 hover:bg-white/10 hover:text-white'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );

  const userBox = (
    <div className="mt-auto border-t border-white/15 pt-4 text-sm text-white">
      <p className="font-semibold">{user.name}</p>
      <p className="truncate text-xs text-white/70">{user.email}</p>
      <p className="mt-1 text-[11px] uppercase tracking-[.16em] text-flicker-orange">{user.roleLabel}</p>
      <div className="mt-3 flex gap-2">
        <Link href="/account" className="fk-btn border border-white/30 text-white hover:bg-white/10">Account</Link>
        <LogoutButton className="fk-btn bg-white text-flicker-indigo hover:bg-flicker-orange hover:text-flicker-indigo" />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-flicker-indigo">
        Skip to content
      </a>
      <aside className="hidden w-64 shrink-0 flex-col bg-flicker-indigo p-5 lg:sticky lg:top-0 lg:flex lg:h-screen">
        <Brand />
        {nav}
        {userBox}
      </aside>
      <div className="flex items-center justify-between bg-flicker-indigo px-4 py-3 lg:hidden">
        <Brand />
        <button type="button" className="fk-btn border border-white/30 text-white" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      {open && (
        <div id="mobile-nav" className="flex flex-col bg-flicker-indigo px-4 pb-5 lg:hidden">
          {nav}
          <div className="mt-4">{userBox}</div>
        </div>
      )}
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
