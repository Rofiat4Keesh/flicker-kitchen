'use client';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export default function TestEmailForm({ defaultTo }: { defaultTo: string }) {
  const [to, setTo] = useState(defaultTo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(null); setSuccess(null);
      const res = await api<{ sent: boolean }>('/emails/test', { method: 'POST', json: { to } });
      setBusy(false);
      if (!res.ok) return setError(res.error);
      setSuccess(`Test email sent to ${to}. Check the inbox (and spam folder) and confirm the sender shows as Flicker Kitchen.`);
    }}>
      <label className="grid gap-1 text-sm font-medium text-flicker-indigo">
        Send a test email to
        <input type="email" required className="fk-input w-72" value={to} onChange={(e) => setTo(e.target.value)} data-testid="test-email-to" />
      </label>
      <button className="fk-btn-primary" disabled={busy} data-testid="test-email-send">{busy ? 'Sending…' : 'Send test email'}</button>
      <div className="w-full"><FormMessage error={error} success={success} /></div>
    </form>
  );
}
