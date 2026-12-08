import { parseBlocks, type Inline } from '@flicker/db/markdown';

function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.type === 'bold' ? <strong key={i} className="font-semibold text-flicker-indigo">{p.text}</strong>
        : p.type === 'link' ? <a key={i} href={p.href} className="fk-link" target="_blank" rel="noreferrer">{p.text}</a>
        : <span key={i} className={p.text.includes('[TO CONFIRM') ? 'rounded bg-amber-100 px-1 text-amber-900' : undefined}>{p.text}</span>,
      )}
    </>
  );
}

/** Renders policy text as React elements (never raw HTML). "[TO CONFIRM" items are highlighted for reviewers. */
export default function PolicyContent({ body }: { body: string }) {
  const blocks = parseBlocks(body);
  return (
    <div className="space-y-4 text-sm leading-7 text-stone-700">
      {blocks.map((b, i) => {
        if (b.type === 'heading') return b.level === 2
          ? <h2 key={i} id={b.id} className="pt-2 text-lg font-semibold text-flicker-indigo">{b.text}</h2>
          : <h3 key={i} id={b.id} className="font-semibold text-flicker-indigo">{b.text}</h3>;
        if (b.type === 'list') {
          const Tag = b.ordered ? 'ol' : 'ul';
          return <Tag key={i} className={`space-y-1 pl-5 ${b.ordered ? 'list-decimal' : 'list-disc'}`}>{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</Tag>;
        }
        if (b.type === 'table') return (
          <div key={i} className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50"><tr>{b.head.map((h, j) => <th key={j} scope="col" className="px-3 py-2 font-semibold text-flicker-indigo"><Inlines parts={h} /></th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j} className="border-t border-stone-100 align-top">{r.map((c, k) => <td key={k} className="px-3 py-2"><Inlines parts={c} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        return <p key={i}><Inlines parts={b.content} /></p>;
      })}
    </div>
  );
}
