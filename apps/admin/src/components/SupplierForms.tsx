'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COUNTRIES } from '@flicker/db/countries';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextField } from './form';

type SupplierV = { id?: string; name: string; contactName: string; email: string; phone: string; notes: string; isActive: boolean };
const emptySupplier: SupplierV = { name: '', contactName: '', email: '', phone: '', notes: '', isActive: true };

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  async function run(path: string, method: string, json: unknown, ok: string) {
    setBusy(true); setError(null); setSuccess(null);
    const res = await api(path, { method, json });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return false; }
    setFe({}); setSuccess(ok); router.refresh();
    return true;
  }
  async function remove(path: string, what: string) {
    if (!window.confirm(`Remove ${what}? If it is in use it is switched off instead.`)) return;
    const res = await api<{ deleted: boolean }>(path, { method: 'DELETE' });
    if (!res.ok) return setError(res.error);
    setSuccess(res.data.deleted ? 'Removed.' : 'In use, so switched off instead.');
    router.refresh();
  }
  return { busy, error, success, fe, run, remove };
}

export function SupplierForm({ initial = emptySupplier }: { initial?: SupplierV }) {
  const [v, setV] = useState(initial);
  const s = useSave();
  return (
    <form noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="supplier-form" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await s.run(initial.id ? `/suppliers/${initial.id}` : '/suppliers', initial.id ? 'PATCH' : 'POST', v, initial.id ? 'Saved.' : 'Supplier added.');
      if (ok && !initial.id) setV(emptySupplier);
    }}>
      <TextField label="Supplier name" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={s.fe.name} />
      <TextField label="Contact person" maxLength={120} value={v.contactName} onChange={(e) => setV({ ...v, contactName: e.target.value })} error={s.fe.contactName} />
      <TextField label="Email" type="email" maxLength={254} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} error={s.fe.email} />
      <TextField label="Phone" type="tel" maxLength={20} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} error={s.fe.phone} />
      <div className="sm:col-span-2 lg:col-span-3"><TextField label="Internal notes" maxLength={1000} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} error={s.fe.notes} /></div>
      <div className="flex items-end gap-3 pb-1">
        <Checkbox label="Active" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
        <button className="fk-btn-primary" disabled={s.busy}>{s.busy ? 'Saving…' : initial.id ? 'Save' : 'Add supplier'}</button>
        {initial.id && <button type="button" className="fk-btn-secondary" onClick={() => s.remove(`/suppliers/${initial.id}`, initial.name)}>Remove</button>}
      </div>
      <div className="sm:col-span-2 lg:col-span-4"><FormMessage error={s.error} success={s.success} /></div>
    </form>
  );
}

type LocationV = { id?: string; name: string; supplierId: string; address: string; city: string; state: string; country: string; isActive: boolean };
const emptyLocation: LocationV = { name: '', supplierId: '', address: '', city: '', state: '', country: 'NG', isActive: true };

export function DispatchLocationForm({ initial = emptyLocation, suppliers }: { initial?: LocationV; suppliers: { id: string; name: string }[] }) {
  const [v, setV] = useState(initial);
  const s = useSave();
  return (
    <form noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="location-form" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await s.run(initial.id ? `/dispatch-locations/${initial.id}` : '/dispatch-locations', initial.id ? 'PATCH' : 'POST', v, initial.id ? 'Saved.' : 'Location added.');
      if (ok && !initial.id) setV(emptyLocation);
    }}>
      <TextField label="Location name" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={s.fe.name} hint='e.g. "FLICKER store, Kubwa".' />
      <SelectField label="Operated by" value={v.supplierId} onChange={(e) => setV({ ...v, supplierId: e.target.value })} error={s.fe.supplierId}>
        <option value="">FLICKER (our own stock)</option>
        {suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </SelectField>
      <TextField label="City / town" required maxLength={80} value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} error={s.fe.city} />
      <TextField label="State / region" maxLength={80} value={v.state} onChange={(e) => setV({ ...v, state: e.target.value })} error={s.fe.state} />
      <div className="sm:col-span-2"><TextField label="Address (internal)" maxLength={300} value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} error={s.fe.address} /></div>
      <SelectField label="Country" value={v.country} onChange={(e) => setV({ ...v, country: e.target.value })} error={s.fe.country}>
        {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </SelectField>
      <div className="flex items-end gap-3 pb-1">
        <Checkbox label="Active" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
        <button className="fk-btn-primary" disabled={s.busy}>{s.busy ? 'Saving…' : initial.id ? 'Save' : 'Add location'}</button>
        {initial.id && <button type="button" className="fk-btn-secondary" onClick={() => s.remove(`/dispatch-locations/${initial.id}`, initial.name)}>Remove</button>}
      </div>
      <div className="sm:col-span-2 lg:col-span-4"><FormMessage error={s.error} success={s.success} /></div>
    </form>
  );
}
