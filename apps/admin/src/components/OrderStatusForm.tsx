'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { STATUS_LABEL } from '@/lib/format';
import { api } from './api-client';
import { FormMessage } from './form';

export default function OrderStatusForm({ orderId, allowed }: { orderId: string; allowed: string[] }) {
  const router = useRouter();
  const [status, setStatus] = useState(allowed[0] ?? '');
  const [carrier, setCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (allowed.length === 0) {
    return <p className="text-sm text-stone-600">No further status changes are available from the Admin Portal for this order.</p>;
  }

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (status === 'CANCELLED' && !window.confirm('Cancel this order? Its stock is returned to inventory. This cannot be undone from the Admin Portal.')) return;
        setBusy(true);
        setError(null);
        setSuccess(null);
        const res = await api(`/orders/${orderId}/status`, { json: { status, carrier: carrier || undefined, trackingNumber: trackingNumber || undefined, note: note || undefined } });
        setBusy(false);
        if (!res.ok) return setError(res.error);
        setSuccess(`Order marked as ${STATUS_LABEL[status]}.`);
        setNote('');
        router.refresh();
      }}
    >
      <label htmlFor="order-status" className="fk-label">Move order to</label>
      <div className="flex flex-wrap gap-2">
        <select id="order-status" className="fk-input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          {allowed.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Updating…' : 'Update status'}</button>
      </div>
      {status === 'SHIPPED' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Carrier / delivery partner<input className="fk-input mt-1" maxLength={80} value={carrier} onChange={(e) => setCarrier(e.target.value)} /></label>
          <label className="text-sm">Tracking number<input className="fk-input mt-1" maxLength={80} value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} /></label>
        </div>
      )}
      <label className="block text-sm">Internal note (optional)<textarea className="fk-input mt-1" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <FormMessage error={error} success={success} />
    </form>
  );
}
