'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COUNTRIES } from '@flicker/db/countries';
import { NIGERIAN_STATES } from '@flicker/db/shipping';
import { api } from './api-client';
import { Checkbox, FormMessage, TextField } from './form';

export type ZoneValues = {
  name: string; description: string; kind: 'DOMESTIC' | 'INTERNATIONAL'; states: string[]; countries: string[]; allOtherCountries: boolean; rateMode: 'PER_KG' | 'WEIGHT_BANDS';
  estimate: string; baseFee: string; perKgFee: string; includedKg: string; volumetricDivisor: string;
  expressEnabled: boolean; expressBaseFee: string; expressEstimate: string; isActive: boolean; sortOrder: string;
};
export const emptyZone: ZoneValues = { name: '', description: '', kind: 'DOMESTIC', states: [], countries: [], allOtherCountries: false, rateMode: 'WEIGHT_BANDS', estimate: '', baseFee: '', perKgFee: '', includedKg: '0', volumetricDivisor: '5000', expressEnabled: false, expressBaseFee: '', expressEstimate: '', isActive: true, sortOrder: '0' };
const ABROAD = COUNTRIES.filter((c) => c.code !== 'NG');

export default function ShippingZoneForm({ zoneId, initial, takenStates, takenCountries = {} }: { zoneId?: string; initial: ZoneValues; takenStates: Record<string, string>; takenCountries?: Record<string, string> }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [filter, setFilter] = useState('');
  const toggle = (s: string) => setV((p) => ({ ...p, states: p.states.includes(s) ? p.states.filter((x) => x !== s) : [...p.states, s] }));
  const toggleCountry = (c: string) => setV((p) => ({ ...p, countries: p.countries.includes(c) ? p.countries.filter((x) => x !== c) : [...p.countries, c] }));
  const bands = v.rateMode === 'WEIGHT_BANDS';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSuccess(null);
    const res = await api(zoneId ? `/shipping/zones/${zoneId}` : '/shipping/zones', { method: zoneId ? 'PATCH' : 'POST', json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    setFe({});
    setSuccess(zoneId ? 'Zone saved.' : 'Zone created.');
    if (!zoneId) setV(emptyZone);
    router.refresh();
  }

  async function remove() {
    if (!zoneId || !window.confirm(`Delete the zone "${initial.name}"? Orders already placed keep their delivery fee.`)) return;
    setBusy(true);
    const res = await api(`/shipping/zones/${zoneId}`, { method: 'DELETE' });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Zone name" required maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={fe.name} />
        <TextField label="Approved delivery estimate" maxLength={120} value={v.estimate} onChange={(e) => setV({ ...v, estimate: e.target.value })} error={fe.estimate} hint='Shown to customers exactly as written, e.g. "2–4 working days". Leave blank if not agreed yet.' />
      </div>
      <TextField label="Internal note" maxLength={500} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} error={fe.description} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm"><span className="fk-label">Zone type</span>
          <select className="fk-input" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as ZoneValues['kind'] })}>
            <option value="DOMESTIC">Nigeria (states)</option>
            <option value="INTERNATIONAL">International (countries)</option>
          </select>
        </label>
        <label className="block text-sm"><span className="fk-label">How the fee is worked out</span>
          <select className="fk-input" value={v.rateMode} onChange={(e) => setV({ ...v, rateMode: e.target.value as ZoneValues['rateMode'] })}>
            <option value="WEIGHT_BANDS">Base fee × weight-band multiplier</option>
            <option value="PER_KG">Base fee + fee per extra kg</option>
          </select>
        </label>
      </div>
      {v.kind === 'DOMESTIC' ? (
        <fieldset>
          <legend className="fk-label">States in this zone</legend>
          {fe.states && <p className="mb-1 text-xs font-medium text-red-700">{fe.states[0]}</p>}
          <div className="grid max-h-56 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto rounded-xl border border-stone-200 p-3 text-sm sm:grid-cols-3">
            {NIGERIAN_STATES.map((s) => {
              const other = takenStates[s];
              return (
                <label key={s} className={`flex items-center gap-2 ${other && !v.states.includes(s) ? 'text-stone-400' : ''}`} title={other ? `In "${other}"` : undefined}>
                  <input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={v.states.includes(s)} onChange={() => toggle(s)} />{s}{other && !v.states.includes(s) && <span className="text-[10px]">({other})</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <fieldset>
          <legend className="fk-label">Countries in this zone ({v.allOtherCountries ? 'all other countries' : `${v.countries.length} chosen`})</legend>
          {fe.countries && <p className="mb-1 text-xs font-medium text-red-700">{fe.countries[0]}</p>}
          <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={v.allOtherCountries} onChange={(e) => setV({ ...v, allOtherCountries: e.target.checked })} />All other countries (every country not listed in another active zone)</label>
          {!v.allOtherCountries && <>
          <input type="search" className="fk-input mb-2" placeholder="Filter countries…" aria-label="Filter countries" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <div className="grid max-h-56 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto rounded-xl border border-stone-200 p-3 text-sm sm:grid-cols-3">
            {ABROAD.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase()) || v.countries.includes(c.code)).map((c) => {
              const other = takenCountries[c.code];
              return (
                <label key={c.code} className={`flex items-center gap-2 ${other && !v.countries.includes(c.code) ? 'text-stone-400' : ''}`}>
                  <input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={v.countries.includes(c.code)} onChange={() => toggleCountry(c.code)} />{c.name}{other && !v.countries.includes(c.code) && <span className="text-[10px]">({other})</span>}
                </label>
              );
            })}
          </div>
          </>}
          <p className="mt-1 text-xs text-stone-500">Enter fees only from a verified courier rate card. Without fees, customers in these countries request a quotation.</p>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-4">
        <TextField label="Base fee (₦)" inputMode="decimal" value={v.baseFee} onChange={(e) => setV({ ...v, baseFee: e.target.value })} error={fe.baseFee} hint={bands ? 'Fee for parcels up to the first weight band.' : "Leave both fees blank to keep 'to be confirmed'."} />
        {!bands && <TextField label="Weight included (kg)" inputMode="decimal" value={v.includedKg} onChange={(e) => setV({ ...v, includedKg: e.target.value })} error={fe.includedKg} />}
        {!bands && <TextField label="Fee per extra kg (₦)" inputMode="decimal" value={v.perKgFee} onChange={(e) => setV({ ...v, perKgFee: e.target.value })} error={fe.perKgFee} />}
        <TextField label="Volumetric divisor" inputMode="numeric" value={v.volumetricDivisor} onChange={(e) => setV({ ...v, volumetricDivisor: e.target.value })} error={fe.volumetricDivisor} hint="Use your courier's figure." />
      </div>
      <fieldset className="rounded-xl border border-stone-200 p-3">
        <legend className="px-1 text-sm font-semibold text-flicker-indigo">Express delivery</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Checkbox label="Offer express" hint="Switch on only after the express fee and estimate are confirmed." checked={v.expressEnabled} onChange={(e) => setV({ ...v, expressEnabled: e.target.checked })} />
          <TextField label="Express base fee (₦)" inputMode="decimal" value={v.expressBaseFee} onChange={(e) => setV({ ...v, expressBaseFee: e.target.value })} error={fe.expressBaseFee} />
          <TextField label="Express estimate" maxLength={120} value={v.expressEstimate} onChange={(e) => setV({ ...v, expressEstimate: e.target.value })} error={fe.expressEstimate} />
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-6">
        <Checkbox label="Active" hint="Inactive zones are not used at checkout." checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
        <div className="w-32"><TextField label="Sort order" inputMode="numeric" value={v.sortOrder} onChange={(e) => setV({ ...v, sortOrder: e.target.value })} error={fe.sortOrder} /></div>
      </div>
      <FormMessage error={error} success={success} />
      <div className="flex gap-3">
        <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : zoneId ? 'Save zone' : 'Create zone'}</button>
        {zoneId && <button type="button" className="fk-btn-secondary" disabled={busy} onClick={remove}>Delete</button>}
      </div>
    </form>
  );
}
