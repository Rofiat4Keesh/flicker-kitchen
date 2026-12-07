import Link from 'next/link';
import type { StoreProduct } from '@/lib/products';
import { Icon, type IconName } from './Icons';
import ProductCard from './ProductCard';

/** A titled row of real products: swipeable on phones, a grid on larger screens. Hidden when empty. */
export default function ProductRail({ id, eyebrow, title, href, linkLabel = 'See all', products, icon, tone = 'plain' }: { id: string; eyebrow?: string; title: string; href?: string; linkLabel?: string; products: StoreProduct[]; icon?: IconName; tone?: 'plain' | 'accent' }) {
  if (products.length === 0) return null;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={tone === 'accent' ? 'bg-white/70 py-12' : 'py-12'}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            {eyebrow && <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">{icon && <Icon name={icon} className="h-4 w-4" />}{eyebrow}</p>}
            <h2 id={`${id}-title`} className="mt-1.5 text-2xl font-semibold tracking-tight text-flicker-indigo sm:text-3xl">{title}</h2>
          </div>
          {href && <Link href={href} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-flicker-indigo/20 px-4 py-2 text-sm font-semibold text-flicker-indigo hover:bg-white">{linkLabel}<Icon name="arrowRight" className="h-4 w-4" /></Link>}
        </div>
        <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {products.map((p, i) => (
            <li key={p.id} className="w-[46%] shrink-0 snap-start sm:w-auto"><ProductCard product={p} priority={i < 2 && id === 'featured'} /></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
