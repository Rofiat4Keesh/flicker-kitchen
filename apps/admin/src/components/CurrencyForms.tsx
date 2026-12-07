'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextField } from './form';

type Foreign = 'USD' | 'GBP' | 'EUR';
const NAMES: Record<Foreign, string> = { USD: 'US dollar', GBP: 'British pound', EUR: 'Euro' };

export function ExchangeRateForm({ defaultCurrency = 'USD' }: { defaultCurrency?: Foreign }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const blank = { currency: defaultCurrency as Foreign, rate: '', source: '', observedAt: today, note: '' };
  const [v, setV] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`Record 1 ${v.currency} = ₦${v.rate} as a manual rate? It overrides automatic rates for ${v.currency} and is used for new orders from now on.`)) return;
    setBusy(true); setError(null); setSuccess(null);
    const res = await api('/currency/rates', { json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    setFe({}); setV({ ...blank, currency: v.currency }); setSuccess('Manual rate recorded.');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Currency" value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value as Foreign })} error={fe.currency}>
          {(Object.keys(NAMES) as Foreign[]).map((c) => <option key={c} value={c}>{c} · {NAMES[c]}</option>)}
        </SelectField>
        <TextField label={`Naira per 1 ${v.currency}`} required inputMode="decimal" value={v.rate} onChange={(e) => setV({ ...v, rate: e.target.value })} error={fe.rate} hint="Exactly as published by your source." />
        <TextField label="Rate date" type="date" required max={today} value={v.observedAt} onChange={(e) => setV({ ...v, observedAt: e.target.value })} error={fe.observedAt} />
      </div>
      <TextField label="Source" required maxLength={200} value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} error={fe.source} hint="Where the rate comes from, e.g. the official source or your bank's quoted rate." />
      <TextField label="Note" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} error={fe.note} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record manual rate'}</button>
    </form>
  );
}

export function CurrencySettingsForm({ initial, hasRate }: { initial: { enabled: Foreign[]; useManual: Record<Foreign, boolean>; autoEnabled: boolean; autoMaxAgeHours: number }; hasRate: Record<Foreign, { manual: boolean; automatic: boolean }> }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const toggle = (c: Foreign) => setV((p) => ({ ...p, enabled: p.enabled.includes(c) ? p.enabled.filter((x) => x !== c) : [...p.enabled, c] }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSuccess(null);
    const res = await api('/currency/settings', { method: 'PUT', json: v });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSuccess('Settings saved.');
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="fk-label">Show prices in (naira is always shown)</legend>
        {(Object.keys(NAMES) as Foreign[]).map((c) => (
          <Checkbox key={c} label={`${c} · ${NAMES[c]}`} hint={hasRate[c].manual || hasRate[c].automatic ? undefined : 'No rate yet'} checked={v.enabled.includes(c)} onChange={() => toggle(c)} />
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="fk-label">Which rate to use</legend>
        <p className="text-xs text-stone-500">A manual rate overrides automatic rates until you switch the currency back to automatic.</p>
        {(Object.keys(NAMES) as Foreign[]).map((c) => (
          <div key={c} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="w-12 font-semibold">{c}</span>
            <label className="inline-flex items-center gap-1"><input type="radio" name={`use-${c}`} checked={v.useManual[c]} onChange={() => setV({ ...v, useManual: { ...v.useManual, [c]: true } })} /> Manual rate (override){!hasRate[c].manual && <span className="text-xs text-stone-500"> · none recorded</span>}</label>
            <label className="inline-flex items-center gap-1"><input type="radio" name={`use-${c}`} checked={!v.useManual[c]} onChange={() => setV({ ...v, useManual: { ...v.useManual, [c]: false } })} /> Automatic rate</label>
          </div>
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="fk-label">Automatic rates</legend>
        <Checkbox label="Update rates automatically" hint="Fetched from the provider shown above, at most once per period. Large jumps (over 25%) are not used." checked={v.autoEnabled} onChange={(e) => setV({ ...v, autoEnabled: e.target.checked })} />
        <TextField label="Update every (hours)" type="number" min={1} max={168} value={String(v.autoMaxAgeHours)} onChange={(e) => setV({ ...v, autoMaxAgeHours: Number(e.target.value) })} />
      </fieldset>
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save currency settings'}</button>
    </form>
  );
}

export function RefreshRatesButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  async function run() {
    setBusy(true); setError(null); setSuccess(null);
    const res = await api<{ recorded: { currency: string; rate: number }[]; skipped: string[]; error: string | null }>('/currency/refresh', { method: 'POST' });
    setBusy(false);
    if (!res.ok) { setError(res.error); router.refresh(); return; }
    const d = res.data;
    setSuccess(d.recorded.length ? `Updated: ${d.recorded.map((r) => `${r.currency} ₦${r.rate.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`).join(', ')}.${d.skipped.length ? ` Skipped: ${d.skipped.join('; ')}` : ''}` : `No rate was used. ${d.skipped.join('; ')}`);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <button type="button" className="fk-btn-secondary" disabled={busy} onClick={run}>{busy ? 'Fetching…' : 'Fetch automatic rates now'}</button>
      <FormMessage error={error} success={success} />
    </div>
  );
}
