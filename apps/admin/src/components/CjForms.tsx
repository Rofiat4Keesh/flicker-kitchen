'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, SelectField, TextField } from './form';

export function CjMarkupForm({ markupPercent }: { markupPercent: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(markupPercent));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string; field?: string[] }>({});
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setMsg({});
        const res = await api('/cj/settings', { method: 'PUT', json: { markupPercent: value } });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error, field: res.fieldErrors?.markupPercent });
        setMsg({ success: 'Markup saved. New imports use it; run "Update prices and stock" to reprice imported products.' });
        router.refresh();
      }}
    >
      <div className="w-40"><TextField label="Markup (%)" name="markupPercent" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={msg.field} required /></div>
      <button className="fk-btn-primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save markup'}</button>
      <div className="basis-full"><FormMessage error={msg.error} success={msg.success} /></div>
    </form>
  );
}

export function CjSyncButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="fk-btn-secondary"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true); setMsg({});
          const res = await api<{ checked: number; priceChanged: number; stockChanged: number; failed: { name: string; error: string }[]; remaining: number }>('/cj/sync', { method: 'POST' });
          setBusy(false);
          if (!res.ok) return setMsg({ error: res.error });
          const d = res.data;
          setMsg({
            success: `Checked ${d.checked} product(s): ${d.priceChanged} price change(s), ${d.stockChanged} stock change(s).${d.remaining ? ` ${d.remaining} more: run again.` : ''}`,
            error: d.failed.length ? `Could not update: ${d.failed.map((f) => `${f.name} (${f.error})`).join('; ')}` : undefined,
          });
          router.refresh();
        }}
      >
        {busy ? 'Updating… (CJ allows one request per second)' : 'Update prices and stock'}
      </button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

export function CjImportButton({ pid, vid, label, categories }: { pid: string; vid: string; label: string; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-44">
        <SelectField label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">No category</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
      </div>
      <button
        type="button"
        className="fk-btn-primary"
        disabled={busy}
        aria-label={`Import ${label}`}
        onClick={async () => {
          setBusy(true); setError(null);
          const res = await api<{ id: string }>('/cj/import', { json: { pid, vid, categoryId: categoryId || null } });
          setBusy(false);
          if (!res.ok) {
            const existing = res.fieldErrors?.productId?.[0];
            if (existing) return router.push(`/products/${existing}`);
            return setError(res.error);
          }
          router.push(`/products/${res.data.id}`);
        }}
      >
        {busy ? 'Importing…' : 'Import as Draft'}
      </button>
      {error && <p className="basis-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
