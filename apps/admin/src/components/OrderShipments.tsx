'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, SelectField, TextField } from './form';

type Opt = { id: string; name: string };
type Item = { id: string; productName: string; quantity: number; remaining: number; supplierId: string | null; dispatchLocationId: string | null };
export type ShipmentRow = {
  id: string; sequence: number; status: string; supplier: string | null; location: string | null; courierId: string | null; carrierName: string | null;
  trackingNumber: string | null; trackingUrl: string | null; packageCount: number; items: { productName: string; quantity: number }[]; createdByName: string; next: string[];
};

const LABEL: Record<string, string> = { PENDING: 'Being prepared', PACKED: 'Packed', SHIPPED: 'Shipped', DELIVERED: 'Delivered', RETURNED: 'Returned', CANCELLED: 'Cancelled' };

function ShipmentEditor({ orderId, s, couriers }: { orderId: string; s: ShipmentRow; couriers: Opt[] }) {
  const router = useRouter();
  const [status, setStatus] = useState(s.status);
  const [courierId, setCourierId] = useState(s.courierId ?? '');
  const [carrierName, setCarrierName] = useState(s.carrierName ?? '');
  const [tracking, setTracking] = useState(s.trackingNumber ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const closed = s.next.length === 0;
  return (
    <li className="rounded-xl border border-stone-200 p-4 text-sm" data-testid="shipment">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-flicker-indigo">Parcel {s.sequence}{s.packageCount > 1 ? ` · ${s.packageCount} packages` : ''}</p>
        <span className="rounded-full bg-flicker-cream px-2.5 py-0.5 text-xs font-semibold text-flicker-indigo" data-testid="shipment-status">{LABEL[s.status] ?? s.status}</span>
      </div>
      <p className="mt-1 text-stone-700">{s.items.map((i) => `${i.productName} × ${i.quantity}`).join(', ')}</p>
      <p className="text-xs text-stone-500">{[s.supplier ? `Supplier: ${s.supplier}` : 'FLICKER stock', s.location ? `from ${s.location}` : null, `created by ${s.createdByName}`].filter(Boolean).join(' · ')}</p>
      {s.trackingUrl && <p className="mt-1 text-xs"><a className="fk-link" href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Open tracking page ↗</a></p>}
      {!closed && (
        <form className="mt-3 grid gap-3 sm:grid-cols-2" noValidate onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(null); setSuccess(null);
          const res = await api(`/orders/${orderId}/shipments/${s.id}`, { method: 'PATCH', json: { status, courierId, carrierName, trackingNumber: tracking } });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          setSuccess('Parcel updated.'); router.refresh();
        }}>
          <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value={s.status}>{LABEL[s.status]}</option>
            {s.next.map((n) => <option key={n} value={n}>{LABEL[n]}</option>)}
          </SelectField>
          <SelectField label="Courier" value={courierId} onChange={(e) => setCourierId(e.target.value)}>
            <option value="">Other (type below)</option>
            {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          {!courierId && <TextField label="Carrier name" maxLength={80} value={carrierName} onChange={(e) => setCarrierName(e.target.value)} />}
          <TextField label="Tracking number" maxLength={80} value={tracking} onChange={(e) => setTracking(e.target.value)} />
          <div className="sm:col-span-2 flex items-center gap-3"><button className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Update parcel'}</button><FormMessage error={error} success={success} /></div>
        </form>
      )}
    </li>
  );
}

/** Parcels for an order: create (split by supplier or location) and update courier, tracking and status. */
export default function OrderShipments({ orderId, items, shipments, couriers, suppliers, locations, canEdit }: { orderId: string; items: Item[]; shipments: ShipmentRow[]; couriers: Opt[]; suppliers: Opt[]; locations: Opt[]; canEdit: boolean }) {
  const router = useRouter();
  const open = items.filter((i) => i.remaining > 0);
  const [qty, setQty] = useState<Record<string, string>>(Object.fromEntries(open.map((i) => [i.id, String(i.remaining)])));
  const [supplierId, setSupplierId] = useState('');
  const [dispatchLocationId, setDispatchLocationId] = useState('');
  const [courierId, setCourierId] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [tracking, setTracking] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {shipments.length === 0 ? <p className="text-sm text-stone-600">No parcels yet.</p> : (
        <ul className="space-y-3">{shipments.map((s) => (canEdit ? <ShipmentEditor key={s.id} orderId={orderId} s={s} couriers={couriers} /> : (
          <li key={s.id} className="rounded-xl border border-stone-200 p-4 text-sm"><p className="font-semibold">Parcel {s.sequence}: {LABEL[s.status]}</p><p className="text-stone-600">{s.items.map((i) => `${i.productName} × ${i.quantity}`).join(', ')}</p></li>
        )))}</ul>
      )}
      {canEdit && open.length > 0 && (
        <form noValidate className="space-y-3 rounded-xl bg-flicker-cream/60 p-4" data-testid="new-shipment" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError(null);
          const chosen = open.map((i) => ({ orderItemId: i.id, quantity: Number(qty[i.id] || 0) })).filter((i) => i.quantity > 0);
          const res = await api(`/orders/${orderId}/shipments`, { json: { items: chosen, supplierId, dispatchLocationId, courierId, carrierName, trackingNumber: tracking, packageCount } });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          router.refresh();
        }}>
          <p className="text-sm font-semibold text-flicker-indigo">New parcel</p>
          <p className="text-xs text-stone-600">Split the order into several parcels when items come from different suppliers or locations. The customer still pays the delivery fee once.</p>
          <div className="space-y-2">
            {open.map((i) => (
              <label key={i.id} className="flex items-center justify-between gap-3 text-sm">
                <span>{i.productName} <span className="text-xs text-stone-500">({i.remaining} of {i.quantity} left)</span></span>
                <input type="number" min={0} max={i.remaining} className="fk-input w-20" aria-label={`Quantity of ${i.productName}`} value={qty[i.id] ?? ''} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">From the products (or FLICKER)</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>
            <SelectField label="Ships from" value={dispatchLocationId} onChange={(e) => setDispatchLocationId(e.target.value)}><option value="">From the products</option>{locations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>
            <SelectField label="Courier" value={courierId} onChange={(e) => setCourierId(e.target.value)}><option value="">Not yet / other</option>{couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>
            {!courierId && <TextField label="Carrier name" maxLength={80} value={carrierName} onChange={(e) => setCarrierName(e.target.value)} />}
            <TextField label="Tracking number" maxLength={80} value={tracking} onChange={(e) => setTracking(e.target.value)} />
            <TextField label="Packages" inputMode="numeric" value={packageCount} onChange={(e) => setPackageCount(e.target.value)} />
          </div>
          <FormMessage error={error} />
          <button className="fk-btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create parcel'}</button>
        </form>
      )}
    </div>
  );
}

/** Delivery fee for an order awaiting a quotation (before payment only). */
export function ShippingQuoteForm({ orderId, current }: { orderId: string; current: string | null }) {
  const router = useRouter();
  const [amount, setAmount] = useState(current ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  return (
    <form noValidate className="space-y-3" data-testid="shipping-quote-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null); setSuccess(null);
      const res = await api(`/orders/${orderId}/shipping-quote`, { json: { amount, note } });
      setBusy(false);
      if (!res.ok) return setError(res.error);
      setSuccess('Delivery fee saved and order total updated.'); router.refresh();
    }}>
      <TextField label="Delivery fee (₦)" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} hint="From the courier's verified quote. Replaces any earlier quote; never added twice." />
      <TextField label="Internal note (courier, quote reference)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      <FormMessage error={error} success={success} />
      <button className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save delivery fee'}</button>
    </form>
  );
}
