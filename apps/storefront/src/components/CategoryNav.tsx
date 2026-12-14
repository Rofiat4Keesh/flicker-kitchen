'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';

type Cat = { id: string; name: string; slug: string };

/** Which item matches the current page: 'all', 'new', 'deals', 'cat:<slug>', or null. */
function useActiveKey(): string | null {
  const pathname = usePathname();
  const sp = useSearchParams();
  if (pathname !== '/shop') return null;
  const cat = sp.get('category');
  if (cat) return `cat:${cat}`;
  if (sp.get('new') === '1') return 'new';
  if (sp.get('deals') === '1') return 'deals';
  return sp.get('q') ? null : 'all';
}

const item = (active: boolean, accent = false) =>
  [
    'group relative flex h-10 items-center gap-1.5 whitespace-nowrap px-3 text-[13px] tracking-[0.01em] transition-colors duration-200',
    'focus:outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-flicker-orange focus-visible:ring-offset-2 focus-visible:ring-offset-flicker-cream',
    // Underline: grows from the centre on hover, stays on the active item.
    'after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:origin-center after:rounded-full after:transition-transform after:duration-300 motion-reduce:after:transition-none',
    active ? 'font-semibold text-flicker-indigo after:scale-x-100 after:bg-flicker-orange' : 'font-medium after:scale-x-0 hover:after:scale-x-100',
    accent ? `text-flicker-orange-deep after:bg-flicker-orange-deep ${active ? '' : 'hover:text-flicker-orange'}` : active ? '' : 'text-stone-600 after:bg-flicker-indigo/40 hover:text-flicker-indigo',
  ].join(' ');

function NavList({ categories, active }: { categories: Cat[]; active: string | null }) {
  const scroller = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', measure); ro.disconnect(); };
  }, [measure]);

  // Bring the current category into view (e.g. one far to the right on a narrow screen).
  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active]);

  const page = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.7, behavior: 'smooth' });
  const mask = edges.left && edges.right
    ? '[mask-image:linear-gradient(to_right,transparent,#000_40px,#000_calc(100%-40px),transparent)]'
    : edges.left ? '[mask-image:linear-gradient(to_right,transparent,#000_40px)]'
    : edges.right ? '[mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)]' : '';
  const cur = (key: string) => (active === key ? { 'aria-current': 'page' as const } : {});

  return (
    <div className="relative mx-auto flex max-w-7xl items-center px-2 sm:px-4 lg:px-6">
      {edges.left && (
        <button type="button" onClick={() => page(-1)} aria-label="Scroll categories left" tabIndex={-1} className="absolute left-1 z-10 hidden h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-flicker-indigo shadow-sm transition hover:border-flicker-indigo/30 hover:shadow md:flex lg:left-3">
          <Icon name="chevron" className="h-4 w-4 rotate-90" />
        </button>
      )}
      <ul ref={scroller} className={`scrollbar-none flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto scroll-smooth ${mask}`} data-testid="category-nav">
        <li className="shrink-0"><Link href="/shop" className={item(active === 'all')} {...cur('all')}>Shop all</Link></li>
        <li className="shrink-0"><Link href="/shop?new=1" className={item(active === 'new')} {...cur('new')}>New arrivals</Link></li>
        <li className="shrink-0"><Link href="/shop?deals=1" className={item(active === 'deals', true)} {...cur('deals')}><Icon name="tag" className="h-4 w-4" />Deals</Link></li>
        {categories.length > 0 && <li aria-hidden className="mx-2 h-4 w-px shrink-0 bg-stone-300/80" />}
        {categories.map((c) => (
          <li key={c.id} className="shrink-0">
            {/* Long names are cut with an ellipsis; the full name is in the title and the link text for screen readers. */}
            <Link href={`/shop?category=${c.slug}`} title={c.name.length > 26 ? c.name : undefined} className={item(active === `cat:${c.slug}`)} {...cur(`cat:${c.slug}`)}>
              <span className="block max-w-[15rem] truncate">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      {edges.right && (
        <button type="button" onClick={() => page(1)} aria-label="Scroll categories right" tabIndex={-1} className="absolute right-1 z-10 hidden h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-flicker-indigo shadow-sm transition hover:border-flicker-indigo/30 hover:shadow md:flex lg:right-3">
          <Icon name="chevron" className="h-4 w-4 -rotate-90" />
        </button>
      )}
    </div>
  );
}

function WithActive({ categories }: { categories: Cat[] }) {
  return <NavList categories={categories} active={useActiveKey()} />;
}

/**
 * Category row under the header: every active category, scrollable sideways (swipe, trackpad, keyboard
 * or the arrow buttons) with no visible scrollbar, faded edges when more is hidden, and the current
 * page marked. Rendered without the active mark until the URL is available.
 */
export default function CategoryNav({ categories }: { categories: Cat[] }) {
  return (
    <nav aria-label="Shop categories" className="border-t border-stone-200/70">
      <Suspense fallback={<NavList categories={categories} active={null} />}>
        <WithActive categories={categories} />
      </Suspense>
    </nav>
  );
}
