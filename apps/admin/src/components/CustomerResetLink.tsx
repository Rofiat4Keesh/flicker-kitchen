'use client';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export default function CustomerResetLink({ customerId, emailEnabled = false }: { customerId: string; emailEnabled?: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-xs text-stone-600">Only after confirming the request came from this customer (e.g. from the email on file). The link works once and expires in 24 hours.</p>
      <button type="button" className="fk-btn-secondary" disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        const res = await api<{ path: string }>(`/customers/${customerId}/reset-link`, { method: 'POST' });
        setBusy(false);
        if (!res.ok) return setError(res.error);
        setLink(`${window.location.origin}${res.data.path}`);
      }}>{busy ? 'Working…' : 'Create password link'}</button>
      {emailEnabled && (
        <button type="button" className="fk-btn-secondary ml-2" disabled={busy} data-testid="reset-email" onClick={async () => {
          setBusy(true); setError(null); setEmailed(false);
          const res = await api<{ sent: boolean }>(`/customers/${customerId}/reset-email`, { method: 'POST' });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          setEmailed(true);
        }}>Email link to customer</button>
      )}
      {emailed && <p className="text-sm text-emerald-700" role="status">Password link emailed to the customer&apos;s address on file.</p>}
      {link && <p className="break-all rounded-xl bg-flicker-cream p-3 font-mono text-xs" data-testid="reset-link">{link}</p>}
      <FormMessage error={error} />
    </div>
  );
}
