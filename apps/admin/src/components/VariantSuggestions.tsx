'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export type SuggestionItem = {
  id: string; title: string; source: string; optionNames: string[]; parentProductId: string | null;
  proposal: { productId: string; options: Record<string, string> }[];
  products: { id: string; name: string; status: string; sku: string | null; supplierSku: string | null; price: string; stock: number; image: string | null; orders: number }[];
};

const SOURCES: Record<string, string> = {
  CJ_REVIEW: 'Imported together from one CJ product',
  CJ_PRODUCT: 'Same CJ product id',
  CJ_NAME: 'CJ listings with the same name and different options',
};

export function ScanButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button type="button" className="fk-btn-primary" disabled={busy} data-testid="scan-variants" onClick={async () => {
        setBusy(true); setMsg({});
        const res = await api<{ added: number; superseded: number; pending: number }>('/variant-suggestions/scan', { json: {} });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error });
        setMsg({ success: res.data.added ? `${res.data.added} new suggestion(s) found.` : 'No new groups found.' });
        router.refresh();
      }}>{busy ? 'Looking…' : 'Look for related listings'}</button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

/** One suggestion: the admin checks the name, options and values, picks the main listing, then approves or rejects. */
export function SuggestionCard({ s, editable }: { s: SuggestionItem; editable: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(s.title);
  const [names, setNames] = useState(s.optionNames);
  const [rows, setRows] = useState(s.proposal.map((p) => ({ ...p, keep: true })));
  const [parentId, setParentId] = useState(s.parentProductId ?? s.proposal[0]?.productId ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  const product = (id: string) => s.products.find((p) => p.id === id);

  const rename = (i: number, value: string) => {
    const old = names[i];
    setNames((ns) => ns.map((n, k) => (k === i ? value : n)));
    setRows((rs) => rs.map((r) => { const o = { ...r.options, [value]: r.options[old] ?? '' }; if (value !== old) delete o[old]; return { ...r, options: o }; }));
  };

  async function send(action: 'approve' | 'reject') {
    if (action === 'approve' && !window.confirm(`Group ${rows.filter((r) => r.keep).length} listings into “${title}”? The other listings are archived and their pages redirect to it.`)) return;
    setBusy(true); setMsg({});
    const kept = rows.filter((r) => r.keep);
    const res = await api<{ productId?: string }>(`/variant-suggestions/${s.id}`, {
      json: action === 'approve'
        ? { action, title, parentProductId: parentId, optionNames: names, proposal: kept.map((r) => ({ productId: r.productId, options: Object.fromEntries(names.map((n) => [n, r.options[n] ?? ''])) })), note: note || null }
        : { action, note: note || null },
    });
    setBusy(false);
    if (!res.ok) return setMsg({ error: res.fieldErrors ? `${res.error} ${Object.values(res.fieldErrors).flat()[0] ?? ''}` : res.error });
    setMsg({ success: action === 'approve' ? 'Grouped. Open the product to check its variants.' : 'Rejected: the listings stay separate.' });
    router.refresh();
  }

  return (
    <article className="fk-card space-y-3" data-testid="variant-suggestion">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-64 flex-1">
          {editable
            ? <label className="fk-label">Product name<input className="fk-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} data-testid="suggestion-title" /></label>
            : <h2 className="text-lg font-semibold text-flicker-indigo">{s.title}</h2>}
          <p className="mt-1 text-xs text-stone-500">{SOURCES[s.source] ?? s.source}</p>
        </div>
        {editable && (
          <div className="flex flex-wrap items-end gap-2">
            {names.map((n, i) => (
              <label key={i} className="text-xs text-stone-600">Option {i + 1}<input className="fk-input w-32 py-1.5" value={n} maxLength={40} onChange={(e) => rename(i, e.target.value)} aria-label={`Option ${i + 1} name`} /></label>
            ))}
            {names.length < 3 && <button type="button" className="fk-btn-secondary py-1.5 text-xs" onClick={() => setNames((ns) => [...ns, ns.includes('Size') ? 'Design' : 'Size'])}>+ Option</button>}
            {names.length > 1 && <button type="button" className="fk-btn-secondary py-1.5 text-xs" onClick={() => setNames((ns) => ns.slice(0, -1))}>− Option</button>}
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="fk-table min-w-full text-sm">
          <thead>
            <tr>
              {editable && <th scope="col">Include</th>}
              {editable && <th scope="col">Main</th>}
              <th scope="col">Listing</th>
              {names.map((n, i) => <th key={i} scope="col">{n}</th>)}
              <th scope="col">CJ SKU</th>
              <th scope="col" className="text-right">Price</th>
              <th scope="col" className="text-right">Stock</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const p = product(r.productId);
              return (
                <tr key={r.productId} className={r.keep ? '' : 'opacity-50'}>
                  {editable && <td><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={r.keep} onChange={(e) => setRows((rs) => rs.map((x, k) => (k === i ? { ...x, keep: e.target.checked } : x)))} aria-label={`Include ${p?.name ?? r.productId}`} /></td>}
                  {editable && <td><input type="radio" name={`parent-${s.id}`} className="h-4 w-4 accent-flicker-indigo" checked={parentId === r.productId} disabled={!r.keep} onChange={() => setParentId(r.productId)} aria-label={`Keep ${p?.name ?? r.productId} as the main listing`} /></td>}
                  <td>
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p?.image ? <img src={p.image} alt="" className="h-10 w-10 rounded object-cover" /> : <span className="h-10 w-10 rounded bg-stone-100" />}
                      <span>{p?.name ?? 'Deleted listing'}<span className="block text-xs text-stone-500">{p?.status}{p?.orders ? ` · in ${p.orders} order line(s)` : ''}</span></span>
                    </div>
                  </td>
                  {names.map((n, k) => (
                    <td key={k}>{editable ? <input className="fk-input w-32 py-1" value={r.options[n] ?? ''} maxLength={60} aria-label={`${n} of ${p?.name ?? r.productId}`} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, options: { ...x.options, [n]: e.target.value } } : x)))} /> : r.options[n]}</td>
                  ))}
                  <td className="text-xs">{p?.supplierSku ?? '—'}</td>
                  <td className="text-right tabular-nums">{p?.price}</td>
                  <td className="text-right tabular-nums">{p?.stock}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-64 flex-1 text-xs text-stone-600">Note (optional)<input className="fk-input py-1.5" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
          <button type="button" className="fk-btn-primary" disabled={busy} onClick={() => send('approve')} data-testid="approve-suggestion">{busy ? 'Working…' : 'Approve: group as variants'}</button>
          <button type="button" className="fk-btn-secondary" disabled={busy} onClick={() => send('reject')} data-testid="reject-suggestion">Keep separate</button>
        </div>
      )}
      <FormMessage error={msg.error} success={msg.success} />
    </article>
  );
}
