'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import AddressFields, { emptyAddress, type AddressValue, type CountryOption } from './AddressFields';
import { btnDark, btnOutline, FormMessage } from './Field';

type Address = AddressValue & { id: string; label: string | null; isDefault: boolean; line2: string | null; postalCode: string | null; countryName: string };

export default function AddressBook({ addresses, countries }: { addresses: Address[]; countries?: CountryOption[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | 'new' | null>(addresses.length ? null : 'new');
  const [v, setV] = useState<AddressValue & { label: string; isDefault: boolean }>({ ...emptyAddress, label: '', isDefault: false });
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = (a?: Address) => {
    setFe({}); setError(null);
    if (a) { setV({ fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', city: a.city, state: a.state, postalCode: a.postalCode ?? '', country: a.country, label: a.label ?? '', isDefault: a.isDefault }); setEditing(a.id); }
    else { setV({ ...emptyAddress, label: '', isDefault: false }); setEditing('new'); }
  };

  return (
    <div className="space-y-4">
      <ul className="grid gap-4 md:grid-cols-2">
        {addresses.map((a) => (
          <li key={a.id} className="rounded-2xl border border-stone-200 bg-white p-5 text-sm leading-6">
            <p className="font-semibold text-flicker-indigo">{a.label || 'Address'} {a.isDefault && <span className="ml-2 rounded-full bg-flicker-orange-light px-2 py-0.5 text-xs text-flicker-orange-deep">Default</span>}</p>
            <p>{a.fullName} · {a.phone}</p>
            <p className="text-stone-600">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}{a.state ? `, ${a.state}` : ''}, {a.countryName}{a.postalCode ? ` ${a.postalCode}` : ''}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="text-sm font-semibold text-flicker-indigo underline" onClick={() => start(a)}>Edit</button>
              <button type="button" className="text-sm font-semibold text-[#9a4528] underline" onClick={async () => {
                if (!window.confirm('Delete this address?')) return;
                const res = await api(`/api/account/addresses/${a.id}`, { method: 'DELETE' });
                if (!res.ok) setError(res.error); else router.refresh();
              }}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {editing ? (
        <form noValidate className="space-y-4 rounded-2xl bg-white p-5 shadow-soft" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(null);
          const body = { ...v, label: v.label || undefined, line2: v.line2 || undefined, postalCode: v.postalCode || undefined, country: v.country || 'NG' };
          const res = editing === 'new' ? await api('/api/account/addresses', { json: body }) : await api(`/api/account/addresses/${editing}`, { method: 'PATCH', json: body });
          setBusy(false);
          if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
          setEditing(null); router.refresh();
        }}>
          <h3 className="font-semibold text-flicker-indigo">{editing === 'new' ? 'Add an address' : 'Edit address'}</h3>
          <label className="block text-sm font-medium text-stone-800">Label (optional)<input className="mt-1 block w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm" placeholder="Home, Office…" value={v.label} onChange={(x) => setV({ ...v, label: x.target.value })} /></label>
          <AddressFields v={v} set={(n) => setV({ ...v, ...n })} fe={fe} countries={countries} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-flicker-indigo" checked={v.isDefault} onChange={(x) => setV({ ...v, isDefault: x.target.checked })} /> Use as my default address</label>
          <FormMessage error={error} />
          <div className="flex gap-3"><button className={btnDark} disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>{addresses.length > 0 && <button type="button" className={btnOutline} onClick={() => setEditing(null)}>Cancel</button>}</div>
        </form>
      ) : (
        <>
          <FormMessage error={error} />
          {addresses.length < 10 && <button type="button" className={btnOutline} onClick={() => start()}>+ Add an address</button>}
        </>
      )}
    </div>
  );
}
