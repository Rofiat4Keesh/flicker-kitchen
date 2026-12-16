'use client';
import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';

/** Stock adjustment for a product, or, for a product with options, for the chosen variant. */
export default function StockAdjustForm({ productId, productName, variants }: { productId: string; productName: string; variants?: { id: string; label: string; stock: number }[] }) {
  const router = useRouter();
  const id = useId();
  const [variantId, setVariantId] = useState(variants?.[0]?.id ?? '');
  const [mode, setMode] = useState<'increment' | 'decrement' | 'set'>('increment');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await api<{ stockQuantity: number }>(`/inventory/${productId}`, { json: { mode, quantity: Number(qty), note: note || undefined, ...(variants?.length ? { variantId } : {}) } });
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.fieldErrors?.quantity?.join(' ') ?? res.error });
    setQty('');
    setMsg({ ok: true, text: `Now ${res.data.stockQuantity}` });
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2" aria-label={`Adjust stock for ${productName}`}>
      {variants?.length ? (
        <>
          <label htmlFor={`${id}-variant`} className="sr-only">Variant</label>
          <select id={`${id}-variant`} className="fk-input w-auto py-1.5" value={variantId} onChange={(e) => setVariantId(e.target.value)} data-testid="stock-variant">
            {variants.map((v) => <option key={v.id} value={v.id}>{v.label} (now {v.stock})</option>)}
          </select>
        </>
      ) : null}
      <label htmlFor={`${id}-mode`} className="sr-only">Adjustment type</label>
      <select id={`${id}-mode`} className="fk-input w-auto py-1.5" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
        <option value="increment">Add</option>
        <option value="decrement">Remove</option>
        <option value="set">Set to</option>
      </select>
      <label htmlFor={`${id}-qty`} className="sr-only">Quantity</label>
      <input id={`${id}-qty`} className="fk-input w-24 py-1.5" type="number" min={0} max={1000000} step={1} required value={qty} onChange={(e) => setQty(e.target.value)} />
      <label htmlFor={`${id}-note`} className="sr-only">Reason</label>
      <input id={`${id}-note`} className="fk-input w-40 py-1.5" maxLength={300} placeholder="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="submit" className="fk-btn-secondary py-1.5" disabled={busy || qty === ''}>{busy ? '…' : 'Apply'}</button>
      <span aria-live="polite" className={`text-xs ${msg?.ok ? 'text-flicker-indigo' : 'text-[#9a4528]'}`}>{msg?.text}</span>
    </form>
  );
}
