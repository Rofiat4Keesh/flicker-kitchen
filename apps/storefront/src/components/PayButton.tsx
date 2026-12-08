'use client';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { btnPrimary, FormMessage } from './Field';

/** Starts a Paystack test-mode payment and sends the customer to Paystack's payment page. */
export default function PayButton({ orderNumber, email, total }: { orderNumber: string; email?: string; total: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3 space-y-2" data-testid="pay-now">
      <button type="button" className={`${btnPrimary} w-full`} disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        const token = new URLSearchParams(window.location.search).get('t') ?? undefined;
        const res = await api<{ authorizationUrl: string }>('/api/payments/paystack/initialize', { json: { orderNumber, token, email } });
        if (!res.ok) { setBusy(false); setError(res.error); return; }
        window.location.assign(res.data.authorizationUrl);
      }}>{busy ? 'Opening secure payment…' : `Pay ${total} now`}</button>
      <p className="text-xs leading-5 text-stone-500">Secure payment by Paystack. <strong>Test mode:</strong> use Paystack test cards only; no real money is taken.</p>
      <FormMessage error={error} />
    </div>
  );
}
