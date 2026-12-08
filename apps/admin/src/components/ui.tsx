import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_LABEL } from '@/lib/format';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-flicker-indigo sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-stone-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const TONES: Record<string, string> = {
  ACTIVE: 'bg-flicker-grey text-flicker-indigo',
  DRAFT: 'bg-stone-200 text-stone-700',
  ARCHIVED: 'bg-stone-100 text-stone-500',
  PENDING: 'bg-amber-100 text-amber-800',
  PAID: 'bg-flicker-grey text-flicker-indigo',
  PROCESSING: 'bg-sky-100 text-sky-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-stone-200 text-stone-600',
  REFUNDED: 'bg-rose-100 text-rose-800',
  UNPAID: 'bg-stone-100 text-stone-600',
  SUCCESSFUL: 'bg-emerald-100 text-emerald-800',
  FAILED: 'bg-rose-100 text-rose-800',
  SUPER_ADMIN: 'bg-flicker-orange/20 text-[#8A4300]',
  ADMIN: 'bg-flicker-grey text-flicker-indigo',
  PRODUCT_MANAGER: 'bg-sky-100 text-sky-800',
  ORDER_MANAGER: 'bg-violet-100 text-violet-800',
  FINANCE_MANAGER: 'bg-emerald-100 text-emerald-800',
  SUPPORT_STAFF: 'bg-stone-100 text-stone-700',
};

export function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[value] ?? 'bg-stone-100 text-stone-700'}`}>
      {label ?? STATUS_LABEL[value] ?? value}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-10 text-center">
      <p className="font-semibold text-flicker-indigo">{title}</p>
      {children && <div className="mt-2 text-sm text-stone-600">{children}</div>}
    </div>
  );
}

export function Pagination({ page, pageCount, basePath, params }: { page: number; pageCount: number; basePath: string; params: Record<string, string | undefined> }) {
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    sp.set('page', String(p));
    return `${basePath}?${sp.toString()}`;
  };
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
      <span className="text-stone-600">
        Page {page} of {pageCount}
      </span>
      <div className="flex gap-2">
        {page > 1 ? <Link className="fk-btn-secondary" href={href(page - 1)}>Previous</Link> : <span className="fk-btn-secondary opacity-50" aria-disabled="true">Previous</span>}
        {page < pageCount ? <Link className="fk-btn-secondary" href={href(page + 1)}>Next</Link> : <span className="fk-btn-secondary opacity-50" aria-disabled="true">Next</span>}
      </div>
    </nav>
  );
}

export function TableWrap({ children, caption }: { children: ReactNode; caption: string }) {
  return (
    <div>
      <p className="mb-1 text-right text-[11px] text-stone-500 md:hidden" aria-hidden="true">Swipe the table sideways to see more columns →</p>
      {/* Focusable so keyboard users can scroll a wide table. */}
      <div className="relative overflow-x-auto rounded-2xl bg-white shadow-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo" tabIndex={0} role="region" aria-label={caption}>
        <table className="fk-table">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </div>
  );
}

export function StatCard({ label, value, href, tone = 'default' }: { label: string; value: number | string; href?: string; tone?: 'default' | 'warn' }) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-[.14em] text-stone-500">{label}</p>
      <p className={`mt-2 text-xl font-semibold tabular-nums leading-tight [overflow-wrap:anywhere] sm:text-2xl xl:text-3xl ${tone === 'warn' ? 'text-flicker-orange-deep' : 'text-flicker-indigo'}`}>{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="fk-card block transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo">
      {body}
    </Link>
  ) : (
    <div className="fk-card">{body}</div>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <div className={`rounded-xl px-4 py-3 text-sm ${tone === 'warn' ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200' : 'bg-flicker-grey/60 text-flicker-indigo'}`}>{children}</div>
  );
}
