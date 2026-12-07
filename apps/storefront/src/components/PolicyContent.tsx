import Link from 'next/link';
import { parseBlocks, type Inline } from '@flicker/db/markdown';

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

/** Renders published policy text as React elements; no HTML from the database is ever injected. */
export default function PolicyContent({ body }: { body: string }) {
  const blocks = parseBlocks(body);
  const toc = blocks.filter((b) => b.type === 'heading' && b.level === 2) as { text: string; id: string }[];
  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      {toc.length > 2 ? (
        <nav aria-label="On this page" className="hidden lg:block">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-stone-500">On this page</p>
          <ul className="sticky top-28 mt-3 space-y-2 text-sm">{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="text-stone-600 hover:text-flicker-indigo">{t.text}</a></li>)}</ul>
        </nav>
      ) : <div className="hidden lg:block" />}
      <div className="max-w-3xl space-y-4 rounded-2xl bg-white p-6 text-[15px] leading-7 text-stone-700 shadow-soft sm:p-8">
        {blocks.map((b, i) => {
          if (b.type === 'heading') return b.level === 2
            ? <h2 key={i} id={b.id} className="scroll-mt-28 pt-3 font-heading text-xl font-bold text-flicker-indigo">{b.text}</h2>
            : <h3 key={i} id={b.id} className="scroll-mt-28 pt-1 font-heading font-semibold text-flicker-indigo">{b.text}</h3>;
          if (b.type === 'list') {
            const Tag = b.ordered ? 'ol' : 'ul';
            return <Tag key={i} className={`space-y-1.5 pl-6 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-flicker-orange-deep`}>{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</Tag>;
          }
          return <p key={i}><Inlines parts={b.content} /></p>;
        })}
      </div>
    </div>
  );
}
