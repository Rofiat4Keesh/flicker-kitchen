'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, TextField } from './form';

export function ExchangeRateForm() {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const blank = { rate: '', source: '', observedAt: today, note: '' };
  const [v, setV] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Record 1 USD = ₦${v.rate}? It is used for US dollar prices in the shop and for new orders from now on.`)) return;
    setBusy(true); setError(null); setSuccess(null);
    const res = await api('/currency/rates', { json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    setFe({}); setV(blank); setSuccess('Rate recorded.');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Naira per 1 US dollar" required inputMode="decimal" value={v.rate} onChange={(e) => setV({ ...v, rate: e.target.value })} error={fe.rate} hint="Enter the rate exactly as published by your source." />
        <TextField label="Rate date" type="date" required max={today} value={v.observedAt} onChange={(e) => setV({ ...v, observedAt: e.target.value })} error={fe.observedAt} />
      </div>
      <TextField label="Source" required maxLength={200} value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} error={fe.source} hint="Where the rate comes from, e.g. the official source or your bank's quoted rate." />
      <TextField label="Note" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} error={fe.note} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record rate'}</button>
    </form>
  );
}

export function UsdDisplayToggle({ enabled, hasRate }: { enabled: boolean; hasRate: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggle() {
    setBusy(true); setError(null);
    const res = await api('/currency/settings', { method: 'PUT', json: { usdDisplayEnabled: !enabled } });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <button type="button" className={enabled ? 'fk-btn-secondary' : 'fk-btn-primary'} disabled={busy || (!enabled && !hasRate)} onClick={toggle}>
        {busy ? '…' : enabled ? 'Turn off US dollar prices' : 'Show US dollar prices in the shop'}
      </button>
      {!hasRate && !enabled && <p className="text-xs text-stone-500">Record a rate first.</p>}
      <FormMessage error={error} />
    </div>
  );
}
