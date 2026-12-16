'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export type VariantRow = {
  id: string; options: Record<string, string>; sku: string; priceAmount: string; compareAtAmount: string; stockQuantity: string;
  weightKg: string; lengthCm: string; widthCm: string; heightCm: string; imageId: string; supplierSku: string; supplierVariantId: string;
  isActive: boolean; orderCount: number;
};
type Img = { id: string; url: string };
type Msg = { error?: string; success?: string };

const empty = (names: string[], from?: VariantRow): VariantRow => ({
  id: '', options: Object.fromEntries(names.map((n) => [n, ''])), sku: '', priceAmount: from?.priceAmount ?? '', compareAtAmount: '', stockQuantity: '0',
  weightKg: from?.weightKg ?? '', lengthCm: from?.lengthCm ?? '', widthCm: from?.widthCm ?? '', heightCm: from?.heightCm ?? '', imageId: '', supplierSku: '', supplierVariantId: '', isActive: true, orderCount: 0,
});

const payload = (r: VariantRow) => ({
  options: r.options, sku: r.sku, priceAmount: r.priceAmount, compareAtAmount: r.compareAtAmount, stockQuantity: Number(r.stockQuantity || 0),
  weightKg: r.weightKg, lengthCm: r.lengthCm, widthCm: r.widthCm, heightCm: r.heightCm, imageId: r.imageId, supplierSku: r.supplierSku, supplierVariantId: r.supplierVariantId, isActive: r.isActive,
});

const firstError = (res: { error: string; fieldErrors?: Record<string, string[]> }) => {
  const f = res.fieldErrors ? Object.values(res.fieldErrors).flat()[0] : null;
  return f && f !== res.error ? `${res.error} ${f}` : res.error;
};

/**
 * Options and variants of one product. Each variant has its own option values, SKU, supplier (CJ) SKU and
 * variant id, price, stock, weight, size and photo. Turning options on makes the product its first variant.
 */
export default function VariantManager({ productId, optionNames, variants, images, currency }: { productId: string; optionNames: string[]; variants: VariantRow[]; images: Img[]; currency: string }) {
  const router = useRouter();
  const enabled = variants.length > 0;
  const [names, setNames] = useState<string[]>(optionNames.length ? optionNames : ['Colour']);
  const [first, setFirst] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<VariantRow[]>(variants);
  const [draft, setDraft] = useState<VariantRow>(empty(optionNames, variants[0]));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>({});

  async function saveNames() {
    setBusy('names'); setMsg({});
    const clean = names.map((n) => n.trim()).filter(Boolean);
    const res = await api(`/products/${productId}/variants/options`, { method: 'PUT', json: { optionNames: clean, ...(enabled ? {} : { options: Object.fromEntries(clean.map((n) => [n, first[n] ?? ''])) }) } });
    setBusy(null);
    if (!res.ok) return setMsg({ error: firstError(res) });
    setMsg({ success: enabled ? 'Options saved.' : 'Options turned on: this product is now its first variant. Add the others below.' });
    router.refresh();
  }
  async function saveRow(r: VariantRow) {
    setBusy(r.id); setMsg({});
    const res = await api(`/products/${productId}/variants/${r.id}`, { method: 'PATCH', json: payload(r) });
    setBusy(null);
    if (!res.ok) return setMsg({ error: firstError(res) });
    setMsg({ success: 'Variant saved.' });
    router.refresh();
  }
  async function removeRow(r: VariantRow) {
    const label = optionNames.map((n) => r.options[n]).join(' / ');
    if (!window.confirm(r.orderCount ? `“${label}” appears in orders, so it will be hidden from the shop instead of removed. Continue?` : rows.length === 1 ? `Remove “${label}”? It is the last variant, so options are turned off and its details go back to the product.` : `Remove variant “${label}”?`)) return;
    setBusy(r.id); setMsg({});
    const res = await api<{ hidden?: boolean }>(`/products/${productId}/variants/${r.id}`, { method: 'DELETE' });
    setBusy(null);
    if (!res.ok) return setMsg({ error: firstError(res) });
    setMsg({ success: res.data.hidden ? 'Variant hidden (kept for order history).' : 'Variant removed.' });
    router.refresh();
  }
  async function addRow() {
    setBusy('new'); setMsg({});
    const res = await api(`/products/${productId}/variants`, { json: payload(draft) });
    setBusy(null);
    if (!res.ok) return setMsg({ error: firstError(res) });
    setDraft(empty(optionNames, draft));
    setMsg({ success: 'Variant added.' });
    router.refresh();
  }

  const update = (i: number, patch: Partial<VariantRow>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const cell = 'fk-input py-1.5 text-sm';

  const fields = (r: VariantRow, set: (p: Partial<VariantRow>) => void, label: string) => (
    <>
      {optionNames.map((n) => (
        <label key={n} className="block text-xs text-stone-600">{n}<input className={cell} value={r.options[n] ?? ''} maxLength={60} aria-label={`${n} of ${label}`} onChange={(e) => set({ options: { ...r.options, [n]: e.target.value } })} /></label>
      ))}
      <label className="block text-xs text-stone-600">Price ({currency})<input className={cell} inputMode="decimal" value={r.priceAmount} aria-label={`Price of ${label}`} onChange={(e) => set({ priceAmount: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">Compare-at<input className={cell} inputMode="decimal" value={r.compareAtAmount} aria-label={`Compare-at price of ${label}`} onChange={(e) => set({ compareAtAmount: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">Stock<input className={cell} type="number" min={0} max={1000000} value={r.stockQuantity} aria-label={`Stock of ${label}`} onChange={(e) => set({ stockQuantity: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">SKU<input className={cell} value={r.sku} maxLength={64} aria-label={`SKU of ${label}`} onChange={(e) => set({ sku: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">Supplier (CJ) SKU<input className={cell} value={r.supplierSku} maxLength={100} aria-label={`Supplier SKU of ${label}`} onChange={(e) => set({ supplierSku: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">Supplier variant id (CJ vid)<input className={cell} value={r.supplierVariantId} maxLength={64} aria-label={`Supplier variant id of ${label}`} onChange={(e) => set({ supplierVariantId: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">Weight (kg)<input className={cell} inputMode="decimal" value={r.weightKg} aria-label={`Weight of ${label}`} onChange={(e) => set({ weightKg: e.target.value })} /></label>
      <label className="block text-xs text-stone-600">L × W × H (cm)
        <span className="flex gap-1">
          <input className={cell} inputMode="decimal" value={r.lengthCm} aria-label={`Length of ${label}`} onChange={(e) => set({ lengthCm: e.target.value })} />
          <input className={cell} inputMode="decimal" value={r.widthCm} aria-label={`Width of ${label}`} onChange={(e) => set({ widthCm: e.target.value })} />
          <input className={cell} inputMode="decimal" value={r.heightCm} aria-label={`Height of ${label}`} onChange={(e) => set({ heightCm: e.target.value })} />
        </span>
      </label>
      <label className="block text-xs text-stone-600">Photo
        <select className={cell} value={r.imageId} aria-label={`Photo of ${label}`} onChange={(e) => set({ imageId: e.target.value })}>
          <option value="">Product’s main photo</option>
          {images.map((img, i) => <option key={img.id} value={img.id}>Photo {i + 1}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 self-end pb-2 text-xs text-stone-700"><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={r.isActive} onChange={(e) => set({ isActive: e.target.checked })} />Shown in the shop</label>
    </>
  );

  return (
    <section className="fk-card space-y-4" aria-labelledby="pv-title" data-testid="variant-manager">
      <div>
        <h2 id="pv-title" className="text-lg font-semibold text-flicker-indigo">Options and variants</h2>
        <p className="text-sm text-stone-600">
          {enabled
            ? 'Customers choose these options on the product page. Each variant has its own price, stock, SKU, supplier mapping, weight and photo. The product’s price is the lowest variant price and its stock is the total.'
            : 'Does this product come in different types, colours, sizes, designs or materials? Name the options and give this product’s own values: it becomes the first variant (its SKU, CJ mapping, price, stock, weight and photo move to it unchanged). Then add the other variants.'}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-stone-800">Option names (up to 3)</p>
        <div className="flex flex-wrap items-end gap-2">
          {names.map((n, i) => (
            <div key={i} className="flex items-end gap-1">
              <label className="text-xs text-stone-600">Option {i + 1}<input className={`${cell} w-36`} value={n} maxLength={40} onChange={(e) => setNames((ns) => ns.map((x, k) => (k === i ? e.target.value : x)))} /></label>
              {!enabled && <label className="text-xs text-stone-600">This product’s {n || 'value'}<input className={`${cell} w-36`} value={first[n] ?? ''} maxLength={60} aria-label={`This product’s ${n}`} onChange={(e) => setFirst((f) => ({ ...f, [n]: e.target.value }))} /></label>}
              {names.length > 1 && <button type="button" className="fk-btn-secondary px-2 py-1 text-xs" onClick={() => setNames((ns) => ns.filter((_, k) => k !== i))} aria-label={`Remove option ${n || i + 1}`}>×</button>}
            </div>
          ))}
          {names.length < 3 && <button type="button" className="fk-btn-secondary py-1.5 text-xs" onClick={() => setNames((ns) => [...ns, ns.includes('Size') ? 'Design' : 'Size'])}>+ Add option</button>}
          <button type="button" className="fk-btn-primary py-1.5" disabled={busy !== null} onClick={saveNames} data-testid="save-options">{busy === 'names' ? 'Saving…' : enabled ? 'Save option names' : 'Turn on options'}</button>
        </div>
      </div>

      <FormMessage error={msg.error} success={msg.success} />

      {enabled && (
        <>
          <ul className="space-y-3">
            {rows.map((r, i) => {
              const label = optionNames.map((n) => variants[i]?.options[n]).join(' / ');
              return (
                <li key={r.id} className={`rounded-xl border p-3 ${r.isActive ? 'border-stone-200' : 'border-dashed border-stone-300 bg-stone-50'}`} data-testid="variant-row">
                  <p className="mb-2 text-sm font-semibold text-flicker-indigo">{label}{!variants[i]?.isActive && <span className="ml-2 text-xs font-normal text-stone-500">Hidden</span>}{r.orderCount > 0 && <span className="ml-2 text-xs font-normal text-stone-500">In {r.orderCount} order line(s)</span>}</p>
                  <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{fields(r, (p) => update(i, p), label)}</div>
                  <div className="mt-2 flex gap-2">
                    <button type="button" className="fk-btn-primary py-1.5" disabled={busy !== null} onClick={() => saveRow(r)}>{busy === r.id ? 'Saving…' : 'Save'}</button>
                    <button type="button" className="fk-btn-danger py-1.5" disabled={busy !== null} onClick={() => removeRow(r)}>{r.orderCount ? 'Hide' : 'Remove'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="rounded-xl border border-flicker-indigo/30 p-3" data-testid="variant-new">
            <p className="mb-2 text-sm font-semibold text-flicker-indigo">Add a variant</p>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{fields(draft, (p) => setDraft((d) => ({ ...d, ...p })), 'new variant')}</div>
            <button type="button" className="fk-btn-primary mt-2 py-1.5" disabled={busy !== null} onClick={addRow}>{busy === 'new' ? 'Adding…' : 'Add variant'}</button>
          </div>
        </>
      )}
    </section>
  );
}
