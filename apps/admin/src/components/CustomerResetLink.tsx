'use client';
import { useState } from 'react';
import { api } from './api-client';
import { FormMessage } from './form';

export default function CustomerResetLink({ customerId }: { customerId: string }) {
  const [link, setLink] = useState<string | null>(null);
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
      }}>{busy ? 'Creating…' : 'Create password link'}</button>
      {link && <p className="break-all rounded-xl bg-flicker-cream p-3 font-mono text-xs" data-testid="reset-link">{link}</p>}
      <FormMessage error={error} />
    </div>
  );
}
