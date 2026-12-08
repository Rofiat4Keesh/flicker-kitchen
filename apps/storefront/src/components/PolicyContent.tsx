import Link from 'next/link';
import { parseBlocks, type Block, type Inline } from '@flicker/db/markdown';

function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        if (p.type === 'bold') return <strong key={i} className="font-semibold text-flicker-indigo">{p.text}</strong>;
        if (p.type === 'link') return p.href.startsWith('/')
          ? <Link key={i} href={p.href} className="font-semibold text-flicker-indigo underline underline-offset-2 hover:text-flicker-orange-deep">{p.text}</Link>
          : <a key={i} href={p.href} className="font-semibold text-flicker-indigo underline underline-offset-2 hover:text-flicker-orange-deep" {...(p.href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{p.text}</a>;
        return <span key={i}>{p.text}</span>;
      })}
    </>
  );
}

const plain = (parts: Inline[]) => parts.map((p) => p.text).join('');

/**
 * Responsive table: a normal table from the small breakpoint up; on phones each row becomes a card
 * whose cells are labelled with the column heading (same table markup, so screen readers keep the
 * table semantics).
 */
function PolicyTable({ b }: { b: Extract<Block, { type: 'table' }> }) {
  return (
    <div className="-mx-1 my-2 sm:mx-0 sm:overflow-x-auto sm:rounded-xl sm:border sm:border-stone-200" data-testid="policy-table">
      <table className="w-full border-collapse text-left text-sm max-sm:block">
        <thead className="max-sm:sr-only">
          <tr className="bg-flicker-indigo text-white">
            {b.head.map((h, i) => <th key={i} scope="col" className="whitespace-nowrap px-4 py-3 font-heading text-xs font-semibold uppercase tracking-wide">{plain(h)}</th>)}
          </tr>
        </thead>
        <tbody className="max-sm:block max-sm:space-y-3">
          {b.rows.map((r, i) => (
            <tr key={i} className="align-top even:bg-flicker-cream/60 max-sm:block max-sm:rounded-xl max-sm:border max-sm:border-stone-200 max-sm:bg-white max-sm:p-3 max-sm:shadow-sm sm:border-t sm:border-stone-100">
              {r.map((c, j) => (
                <td key={j} data-label={plain(b.head[j] ?? [])} className={`px-4 py-3 leading-6 max-sm:flex max-sm:items-baseline max-sm:gap-3 max-sm:px-1 max-sm:py-1.5 max-sm:before:w-28 max-sm:before:shrink-0 max-sm:before:text-xs max-sm:before:font-semibold max-sm:before:uppercase max-sm:before:tracking-wide max-sm:before:text-stone-500 max-sm:before:content-[attr(data-label)] ${j === 0 ? 'font-semibold text-flicker-indigo' : ''} ${/^₦|^\d|×$/.test(plain(c)) ? 'sm:whitespace-nowrap' : ''}`}>
                  <span><Inlines parts={c} /></span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Renders published policy text as React elements; no HTML from the database is ever injected. */
export default function PolicyContent({ body }: { body: string }) {
  const blocks = parseBlocks(body);
  const toc = blocks.filter((b) => b.type === 'heading' && b.level === 2) as { text: string; id: string }[];
  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      {toc.length > 2 ? (
        <nav aria-label="On this page" className="hidden lg:block">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-stone-500">On this page</p>
          <ul className="sticky top-28 mt-3 space-y-1 border-l border-stone-200 text-sm">{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="-ml-px block border-l-2 border-transparent py-1 pl-3 text-stone-600 hover:border-flicker-orange hover:text-flicker-indigo">{t.text}</a></li>)}</ul>
        </nav>
      ) : <div className="hidden lg:block" />}
      <article className="min-w-0 max-w-3xl space-y-4 rounded-2xl border border-stone-100 bg-white p-5 text-[15px] leading-7 text-stone-700 shadow-soft sm:p-10">
        {blocks.map((b, i) => {
          if (b.type === 'heading') return b.level === 2
            ? <h2 key={i} id={b.id} className="scroll-mt-28 border-t border-stone-100 pt-7 font-heading text-xl font-bold text-flicker-indigo first:border-t-0 first:pt-0 sm:text-[22px]"><span className="mr-2 inline-block h-5 w-1 translate-y-0.5 rounded-full bg-flicker-orange" aria-hidden />{b.text}</h2>
            : <h3 key={i} id={b.id} className="scroll-mt-28 pt-1 font-heading font-semibold text-flicker-indigo">{b.text}</h3>;
          if (b.type === 'list') {
            const Tag = b.ordered ? 'ol' : 'ul';
            return <Tag key={i} className={`space-y-1.5 pl-6 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-flicker-orange-deep`}>{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</Tag>;
          }
          if (b.type === 'table') return <PolicyTable key={i} b={b} />;
          return <p key={i}><Inlines parts={b.content} /></p>;
        })}
      </article>
    </div>
  );
}
