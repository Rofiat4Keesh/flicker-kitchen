'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COUNTRIES } from '@flicker/db/countries';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextField } from './form';

const ABROAD = COUNTRIES.filter((c) => c.code !== 'NG');

/** Applies the seven approved Nigerian zones (fees, estimates, weight-band pricing). */
export function ApplyApprovedZonesButton({ label = 'Apply the approved Nigerian zones' }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button type="button" className="fk-btn-primary" disabled={busy} onClick={async () => {
        if (!window.confirm('Apply the seven approved Nigerian zones? Zones with the same names are updated, and any other active Nigerian zone is switched off (not deleted).')) return;
        setBusy(true); setError(null); setSuccess(null);
        const res = await api<{ created: string[]; updated: string[]; deactivated: string[] }>('/shipping/apply-approved', { json: {} });
        setBusy(false);
        if (!res.ok) return setError(res.error);
        const d = res.data;
        setSuccess(`Done: ${d.created.length} created, ${d.updated.length} updated${d.deactivated.length ? `, ${d.deactivated.length} other zone(s) switched off` : ''}.`);
        router.refresh();
      }}>{busy ? 'Applying…' : label}</button>
      <FormMessage error={error} success={success} />
    </div>
  );
}

type Band = { upToKg: string; multiplier: string };

/** Weight bands (multipliers) and international delivery. */
export function ShippingSettingsForm({ initial }: { initial: { bands: { upToKg: number; multiplier: number }[]; international: { enabled: boolean; countries: string[] } } }) {
  const router = useRouter();
  const [bands, setBands] = useState<Band[]>(initial.bands.map((b) => ({ upToKg: String(b.upToKg), multiplier: String(b.multiplier) })));
  const [enabled, setEnabled] = useState(initial.international.enabled);
  const [limit, setLimit] = useState(initial.international.countries.length > 0);
  const [countries, setCountries] = useState<string[]>(initial.international.countries);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const setBand = (i: number, k: keyof Band, val: string) => setBands((b) => b.map((x, j) => (j === i ? { ...x, [k]: val } : x)));
  const last = bands[bands.length - 1]?.upToKg || '…';

  return (
    <form noValidate className="space-y-5" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null); setSuccess(null);
      const res = await api('/shipping/settings', { method: 'PUT', json: { bands, international: { enabled, countries: limit ? countries : [] } } });
      setBusy(false);
      if (!res.ok) return setError(res.error + (res.fieldErrors ? ` ${Object.values(res.fieldErrors).flat()[0] ?? ''}` : ''));
      setSuccess('Shipping settings saved.');
      router.refresh();
    }}>
      <fieldset>
        <legend className="fk-label">Weight bands (for zones priced “base fee × multiplier”)</legend>
        <div className="space-y-2">
          {bands.map((b, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3" data-testid="weight-band">
              <span className="pb-2 text-sm text-stone-600">{i === 0 ? '0' : `Above ${bands[i - 1].upToKg || '…'}`} up to</span>
              <div className="w-28"><TextField label={`Band ${i + 1} up to (kg)`} inputMode="decimal" value={b.upToKg} onChange={(e) => setBand(i, 'upToKg', e.target.value)} /></div>
              <div className="w-28"><TextField label="Multiplier" inputMode="decimal" value={b.multiplier} onChange={(e) => setBand(i, 'multiplier', e.target.value)} /></div>
              {bands.length > 1 && <button type="button" className="fk-btn-secondary mb-0.5" onClick={() => setBands((x) => x.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm text-stone-600">Above {last} kg chargeable weight: <strong>manual quotation</strong> by your team.</p>
        {bands.length < 12 && <button type="button" className="fk-btn-secondary mt-2" onClick={() => setBands((x) => [...x, { upToKg: '', multiplier: '' }])}>Add band</button>}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="fk-label">International delivery</legend>
        <Checkbox label="Accept orders for delivery outside Nigeria" hint="Customers choose their country at checkout. Without verified zone rates the order is placed as “shipping quotation requested”." checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        {enabled && (
          <>
            <SelectField label="Destinations" value={limit ? 'LIST' : 'ALL'} onChange={(e) => setLimit(e.target.value === 'LIST')}>
              <option value="ALL">All countries in the list (quotation decides whether we can ship)</option>
              <option value="LIST">Only the countries I choose</option>
            </SelectField>
            {limit && (
              <div>
                <input type="search" className="fk-input mb-2" placeholder="Filter countries…" aria-label="Filter destination countries" value={filter} onChange={(e) => setFilter(e.target.value)} />
                <div className="grid max-h-56 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto rounded-xl border border-stone-200 p-3 text-sm sm:grid-cols-3">
                  {ABROAD.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase()) || countries.includes(c.code)).map((c) => (
                    <label key={c.code} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={countries.includes(c.code)} onChange={() => setCountries((x) => (x.includes(c.code) ? x.filter((y) => y !== c.code) : [...x, c.code]))} />{c.name}</label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-stone-500">{countries.length} chosen.</p>
              </div>
            )}
          </>
        )}
      </fieldset>
      <FormMessage error={error} success={success} />
      <button className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save shipping settings'}</button>
    </form>
  );
}

type Courier = { id?: string; name: string; scope: 'DOMESTIC' | 'INTERNATIONAL' | 'BOTH'; trackingUrlTemplate: string; notes: string; isActive: boolean };
const emptyCourier: Courier = { name: '', scope: 'DOMESTIC', trackingUrlTemplate: '', notes: '', isActive: true };

/** Add or edit one courier. */
export function CourierForm({ initial = emptyCourier }: { initial?: Courier }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  return (
    <form noValidate className="grid gap-3 sm:grid-cols-[1fr_180px_1.4fr_auto] sm:items-end" data-testid="courier-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null); setSuccess(null);
      const res = await api(initial.id ? `/shipping/couriers/${initial.id}` : '/shipping/couriers', { method: initial.id ? 'PATCH' : 'POST', json: v });
      setBusy(false);
      if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
      setFe({}); setSuccess(initial.id ? 'Saved.' : 'Courier added.');
      if (!initial.id) setV(emptyCourier);
      router.refresh();
    }}>
      <TextField label="Courier name" required maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={fe.name} />
      <SelectField label="Handles" value={v.scope} onChange={(e) => setV({ ...v, scope: e.target.value as Courier['scope'] })}>
        <option value="DOMESTIC">Nigeria</option><option value="INTERNATIONAL">International</option><option value="BOTH">Both</option>
      </SelectField>
      <TextField label="Tracking page (optional)" placeholder="https://…{tracking}" maxLength={300} value={v.trackingUrlTemplate} onChange={(e) => setV({ ...v, trackingUrlTemplate: e.target.value })} error={fe.trackingUrlTemplate} />
      <div className="flex items-center gap-3 pb-1">
        <Checkbox label="Active" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
        <button className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : initial.id ? 'Save' : 'Add'}</button>
        {initial.id && <button type="button" className="fk-btn-secondary" disabled={busy} onClick={async () => {
          if (!window.confirm(`Remove ${initial.name}? A courier already used on shipments is switched off instead.`)) return;
          const res = await api<{ deleted: boolean }>(`/shipping/couriers/${initial.id}`, { method: 'DELETE' });
          if (!res.ok) return setError(res.error);
          router.refresh();
        }}>Remove</button>}
      </div>
      <div className="sm:col-span-4"><FormMessage error={error} success={success} /></div>
    </form>
  );
}
