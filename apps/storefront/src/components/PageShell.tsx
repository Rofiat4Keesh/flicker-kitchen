import type { ReactNode } from 'react';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';

export default function PageShell({ eyebrow, title, intro, children, narrow }: { eyebrow?: string; title: string; intro?: ReactNode; children: ReactNode; narrow?: boolean }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="min-h-[60vh] bg-flicker-cream">
        <div className={`mx-auto px-4 py-10 sm:px-6 lg:px-8 ${narrow ? 'max-w-xl' : 'max-w-7xl'}`}>
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">{eyebrow}</p>}
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-flicker-indigo sm:text-4xl">{title}</h1>
          {intro && <div className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">{intro}</div>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
