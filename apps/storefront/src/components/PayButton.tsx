'use client';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { btnPrimary, FormMessage } from './Field';

type Session = { sessionId: string; scriptUrl: string; cancelUrl: string };
type CheckoutJs = { configure(c: { session: { id: string } }): void; showPaymentPage(): void };
declare global { interface Window { Checkout?: CheckoutJs; fkCheckoutError?: (e: unknown) => void } }

/** Loads MPGS Checkout.js from the configured gateway (once), with the cancel and error callbacks. */
function loadCheckout(s: Session, onError: () => void) {
  return new Promise<CheckoutJs>((resolve, reject) => {
    window.fkCheckoutError = onError;
    document.getElementById('mpgs-checkout-js')?.remove();
    const el = document.createElement('script');
    el.id = 'mpgs-checkout-js';
    el.src = s.scriptUrl;
    el.setAttribute('data-error', 'fkCheckoutError');
    el.setAttribute('data-cancel', s.cancelUrl);
    el.onload = () => (window.Checkout ? resolve(window.Checkout) : reject(new Error('Checkout not loaded')));
    el.onerror = () => reject(new Error('Checkout not loaded'));
    document.head.appendChild(el);
  });
}

/** Starts an MPGS test-mode payment and opens the MPGS Hosted Checkout payment page. */
export default function PayButton({ orderNumber, email, total }: { orderNumber: string; email?: string; total: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fail = (msg: string) => { setBusy(false); setError(msg); };
  return (
    <div className="mt-3 space-y-2" data-testid="pay-now">
      <button type="button" className={`${btnPrimary} w-full`} disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        const token = new URLSearchParams(window.location.search).get('t') ?? undefined;
        const res = await api<Session>('/api/payments/mpgs/session', { json: { orderNumber, token, email } });
        if (!res.ok) return fail(res.error);
        try {
          const checkout = await loadCheckout(res.data, () => fail('The payment page reported an error. Please try again.'));
          checkout.configure({ session: { id: res.data.sessionId } });
          checkout.showPaymentPage();
        } catch {
          fail('The secure payment page could not be opened. Please try again shortly.');
        }
      }}>{busy ? 'Opening secure payment…' : `Pay ${total} now`}</button>
      <p className="text-xs leading-5 text-stone-500">Secure card payment by Mastercard Payment Gateway Services (MPGS). <strong>Test mode:</strong> use MPGS test cards only; no real money is taken.</p>
      <FormMessage error={error} />
    </div>
  );
}
