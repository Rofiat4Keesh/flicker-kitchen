'use client';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import type { OrderView as Order } from '@/lib/orders';
import { btnPrimary, Field, FormMessage } from './Field';
import OrderView from './OrderView';
import { useTurnstile } from './Turnstile';

export default function TrackForm({ defaultOrderNumber = '' }: { defaultOrderNumber?: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const ts = useTurnstile('order_tracking');
  return (
    <div className="space-y-8">
      <form noValidate className="grid max-w-2xl gap-4 rounded-2xl bg-white p-6 shadow-soft sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true); setError(null); setOrder(null);
        const res = await api<Order>('/api/track', { json: { orderNumber: fd.get('orderNumber'), email: fd.get('email'), turnstileToken: ts.token } });
        setBusy(false);
        ts.reset();
        if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
        setFe({}); setEmail(String(fd.get('email') ?? '')); setOrder(res.data);
      }}>
        <Field label="Order number" name="orderNumber" placeholder="FK-…" required defaultValue={defaultOrderNumber} error={fe.orderNumber} />
        <Field label="Email used for the order" name="email" type="email" required error={fe.email} />
        <button className={btnPrimary} disabled={busy || !ts.ready}>{busy ? 'Finding…' : 'Track order'}</button>
        <div className="sm:col-span-3">{ts.widget}<FormMessage error={error} /></div>
      </form>
      {order && <OrderView order={order} email={email} />}
    </div>
  );
}
