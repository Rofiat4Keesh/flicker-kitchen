'use client';
/* eslint-disable @next/next/no-img-element -- CJ thumbnails are previewed from CJ's CDN for review only; approval copies images into the shop's storage. */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextField } from './form';

type Outcome = { id: string; name: string; ok: boolean; message: string; productIds?: string[] };

export function KitchenRefreshButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button type="button" className="fk-btn-primary" disabled={busy || disabled} data-testid="kitchen-refresh" onClick={async () => {
        setBusy(true); setMsg({});
        const res = await api<{ categories: number; fetched: number; added: number; updated: number; outside: number; failed: { category: string; error: string }[] }>('/cj/kitchen/refresh', { method: 'POST' });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error });
        const r = res.data;
        setMsg({ success: `${r.added} new kitchen utensil(s) waiting for review, ${r.updated} refreshed${r.outside ? `, ${r.outside} outside the chosen categories ignored` : ''}${r.failed.length ? `. Failed: ${r.failed.map((f) => `${f.category} (${f.error})`).join('; ')}` : ''}. Nothing is published until you approve it.` });
        router.refresh();
      }}>{busy ? 'Looking on CJdropshipping…' : 'Find new kitchen utensils on CJ'}</button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

type Cat = { id: string; name: string; second: string; first: string };

/** Choose which CJ third-level categories count as kitchen utensils (grouped by CJ's second-level category). */
export function KitchenCategoryPicker({ groups, selected }: { groups: { title: string; categories: Cat[] }[]; selected: string[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(new Set(selected));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <form className="space-y-3" data-testid="kitchen-categories" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setMsg({});
      const res = await api('/cj/kitchen/categories', { method: 'PUT', json: { categoryIds: [...chosen] } });
      setBusy(false);
      if (!res.ok) return setMsg({ error: res.error });
      setMsg({ success: 'Saved. Only these CJ categories are searched for kitchen utensils.' });
      router.refresh();
    }}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <fieldset key={g.title} className="space-y-1 rounded-xl bg-stone-50 p-3">
            <legend className="text-sm font-semibold text-flicker-indigo">{g.title}</legend>
            {g.categories.map((c) => (
              <Checkbox key={c.id} label={c.name} checked={chosen.has(c.id)} data-category={c.id} onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(c.id); else next.delete(c.id);
                setChosen(next);
              }} />
            ))}
          </fieldset>
        ))}
      </div>
      <FormMessage error={msg.error} success={msg.success} />
      <button className="fk-btn-secondary" disabled={busy || chosen.size === 0}>{busy ? 'Saving…' : `Save ${chosen.size} kitchen-utensil categor${chosen.size === 1 ? 'y' : 'ies'}`}</button>
    </form>
  );
}

export type ReviewItem = { id: string; pid: string; name: string; sku: string; image: string | null; costUsd: string; category: string | null; price: string; status: string; reviewedByName: string | null; reviewNote: string | null; productIds: string[] };

/** Review board: select products, then approve (import and publish) or reject. */
export function KitchenReviewBoard({ items, status, shopCategories, canAct }: { items: ReviewItem[]; status: 'PENDING' | 'APPROVED' | 'REJECTED'; shopCategories: { id: string; name: string }[]; canAct: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [shopCategoryId, setShopCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);

  async function run(action: 'approve' | 'reject' | 'reopen', ids: string[]) {
    if (!ids.length) return setError('Select at least one product.');
    if (action === 'approve' && !window.confirm(`Approve ${ids.length} product(s)? Each is imported from CJdropshipping and published in the shop straight away.`)) return;
    setBusy(true); setError(null); setOutcomes([]);
    const res = await api<Outcome[]>('/cj/kitchen/review', { json: { ids, action, shopCategoryId: shopCategoryId || null, note: note || null } });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setOutcomes(res.data);
    setSelected(new Set());
    router.refresh();
  }
  const toggle = (id: string, on: boolean) => { const n = new Set(selected); if (on) n.add(id); else n.delete(id); setSelected(n); };
  const all = items.length > 0 && items.every((i) => selected.has(i.id));

  return (
    <div className="space-y-4">
      {canAct && items.length > 0 && status !== 'APPROVED' && (
        <div className="fk-card flex flex-wrap items-end gap-3" data-testid="review-bar">
          <Checkbox label={`Select all on this page (${selected.size} selected)`} checked={all} onChange={(e) => setSelected(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} />
          {status === 'PENDING' && (
            <>
              <div className="min-w-48"><SelectField label="Shop category (optional)" value={shopCategoryId} onChange={(e) => setShopCategoryId(e.target.value)}>
                <option value="">No category</option>
                {shopCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectField></div>
              <button type="button" className="fk-btn-primary" disabled={busy || !selected.size} data-testid="approve-selected" onClick={() => run('approve', [...selected])}>{busy ? 'Working…' : `Approve and publish (${selected.size})`}</button>
              <div className="min-w-48"><TextField label="Reason for rejecting (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
              <button type="button" className="fk-btn-danger" disabled={busy || !selected.size} data-testid="reject-selected" onClick={() => run('reject', [...selected])}>Reject ({selected.size})</button>
            </>
          )}
          {status === 'REJECTED' && <button type="button" className="fk-btn-secondary" disabled={busy || !selected.size} onClick={() => run('reopen', [...selected])}>Move back to review ({selected.size})</button>}
        </div>
      )}
      <FormMessage error={error} />
      {outcomes.length > 0 && (
        <ul role="status" className="space-y-1 rounded-xl bg-stone-50 p-3 text-sm" data-testid="review-outcomes">
          {outcomes.map((o) => <li key={o.id} className={o.ok ? 'text-emerald-800' : 'text-red-700'}>{o.name}: {o.message}</li>)}
        </ul>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" data-testid="review-items">
        {items.map((i) => (
          <li key={i.id} className="fk-card flex flex-col gap-2" data-candidate={i.pid}>
            {canAct && status !== 'APPROVED' && <Checkbox label="Select" checked={selected.has(i.id)} onChange={(e) => toggle(i.id, e.target.checked)} />}
            {i.image && <img src={i.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-xl bg-stone-100 object-cover" />}
            <p className="font-semibold text-flicker-indigo">{i.name}</p>
            <p className="text-xs text-stone-500">{i.sku}{i.category ? ` · ${i.category}` : ''}</p>
            <p className="text-sm">CJ price US${i.costUsd} → <span className="font-semibold">{i.price}</span></p>
            {i.reviewedByName && <p className="text-xs text-stone-500">{status === 'APPROVED' ? 'Approved' : 'Rejected'} by {i.reviewedByName}{i.reviewNote ? `: ${i.reviewNote}` : ''}</p>}
            <div className="mt-auto flex flex-wrap gap-2">
              <Link className="fk-btn-secondary !px-3 !py-1 text-xs" href={`/cj/${encodeURIComponent(i.pid)}`}>Details and variants</Link>
              {status === 'APPROVED' && i.productIds[0] && <Link className="fk-btn-secondary !px-3 !py-1 text-xs" href={`/products/${i.productIds[0]}`}>Open product</Link>}
              {canAct && status === 'PENDING' && <button type="button" className="fk-btn-primary !px-3 !py-1 text-xs" disabled={busy} data-testid={`approve-${i.pid}`} onClick={() => run('approve', [i.id])}>Approve</button>}
              {canAct && status === 'PENDING' && <button type="button" className="fk-btn-danger !px-3 !py-1 text-xs" disabled={busy} data-testid={`reject-${i.pid}`} onClick={() => run('reject', [i.id])}>Reject</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
