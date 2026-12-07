'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export default function OrderNoteForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      const res = await api(`/orders/${orderId}/notes`, { json: { message } });
      setBusy(false);
      if (!res.ok) return setError(res.error);
      setMessage(''); router.refresh();
    }}>
      <label htmlFor="note" className="fk-label">Add an internal note</label>
      <textarea id="note" className="fk-input" rows={2} maxLength={1000} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Call notes, supplier reference, delivery arrangement…" />
      <FormMessage error={error} />
      <button className="fk-btn-secondary" disabled={busy || !message.trim()}>{busy ? 'Saving…' : 'Add note'}</button>
    </form>
  );
}
