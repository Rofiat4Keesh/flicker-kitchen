import PageShell from '@/components/PageShell';
import TrackForm from '@/components/TrackForm';

export const metadata = { title: 'Track your order | FLICKER', description: 'Check the status of your Flicker Kitchen order with your order number and email address.' };

const PAYMENT_RESULT: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  paid: { tone: 'ok', text: 'Thank you: your payment is confirmed (MPGS test mode, no money was taken). Enter your email to see your order.' },
  already_paid: { tone: 'ok', text: 'This payment was already confirmed. Enter your email to see your order.' },
  pending: { tone: 'warn', text: 'We are still waiting for the payment gateway to confirm your payment. Check again in a few minutes.' },
  cancelled: { tone: 'warn', text: 'You left the payment page without paying. Nothing was charged; you can pay later from your order.' },
  failed: { tone: 'warn', text: 'The payment was not completed. You can try again from your order.' },
  mismatch: { tone: 'warn', text: 'We could not match this payment to your order. Our team will check it and contact you.' },
  order_closed: { tone: 'warn', text: 'This order can no longer be paid. Our team will contact you about your payment.' },
  unknown: { tone: 'warn', text: 'We could not find that payment. If money was taken, please contact us with your order number.' },
};

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ order?: string; payment?: string }> }) {
  const { order, payment } = await searchParams;
  const result = payment ? PAYMENT_RESULT[payment] : undefined;
  return (
    <PageShell eyebrow="Order tracking" title="Track your order" intro="Enter the order number from your confirmation and the email address you used at checkout.">
      {result && <p role="status" data-testid="payment-result" className={`mb-6 max-w-2xl rounded-2xl px-5 py-4 text-sm ${result.tone === 'ok' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>{result.text}</p>}
      <TrackForm defaultOrderNumber={order && /^[A-Z0-9-]{4,40}$/i.test(order) ? order.toUpperCase() : ''} />
    </PageShell>
  );
}
