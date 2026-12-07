'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { STATUS_LABEL } from '@/lib/format';
import { api } from './api-client';
import { FormMessage } from './form';

export default function OrderStatusForm({ orderId, allowed }: { orderId: string; allowed: string[] }) {
  const router = useRouter();
  const [status, setStatus] = useState(allowed[0] ?? '');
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
        if (status === 'CANCELLED' && !window.confirm('Cancel this order? This cannot be undone from the Admin Portal.')) return;
        setBusy(true);
        setError(null);
        setSuccess(null);
        const res = await api(`/orders/${orderId}/status`, { json: { status } });
        setBusy(false);
        if (!res.ok) return setError(res.error);
        setSuccess(`Order marked as ${STATUS_LABEL[status]}.`);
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
      <FormMessage error={error} success={success} />
    </form>
  );
}
