'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NIGERIAN_STATES } from '@flicker/db/shipping';
import { api } from './api-client';
import { Checkbox, FormMessage, TextField } from './form';

export type ZoneValues = { name: string; description: string; states: string[]; estimate: string; baseFee: string; perKgFee: string; includedKg: string; volumetricDivisor: string; isActive: boolean; sortOrder: string };
export const emptyZone: ZoneValues = { name: '', description: '', states: [], estimate: '', baseFee: '', perKgFee: '', includedKg: '0', volumetricDivisor: '5000', isActive: true, sortOrder: '0' };

export default function ShippingZoneForm({ zoneId, initial, takenStates }: { zoneId?: string; initial: ZoneValues; takenStates: Record<string, string> }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const toggle = (s: string) => setV((p) => ({ ...p, states: p.states.includes(s) ? p.states.filter((x) => x !== s) : [...p.states, s] }));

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
      <div className="grid gap-4 sm:grid-cols-4">
        <TextField label="Base fee (₦)" inputMode="decimal" value={v.baseFee} onChange={(e) => setV({ ...v, baseFee: e.target.value })} error={fe.baseFee} hint="Leave both fees blank to keep 'to be confirmed'." />
        <TextField label="Weight included (kg)" inputMode="decimal" value={v.includedKg} onChange={(e) => setV({ ...v, includedKg: e.target.value })} error={fe.includedKg} />
        <TextField label="Fee per extra kg (₦)" inputMode="decimal" value={v.perKgFee} onChange={(e) => setV({ ...v, perKgFee: e.target.value })} error={fe.perKgFee} />
        <TextField label="Volumetric divisor" inputMode="numeric" value={v.volumetricDivisor} onChange={(e) => setV({ ...v, volumetricDivisor: e.target.value })} error={fe.volumetricDivisor} hint="Use your courier's figure." />
      </div>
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
