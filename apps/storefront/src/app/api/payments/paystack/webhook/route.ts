import { NextResponse } from 'next/server';
import { paymentConfig, validWebhookSignature } from '@flicker/db/payments';
import { confirmPayment } from '@/lib/payments';

/**
 * Paystack webhook. The signature is checked, and the event body is NOT trusted for the result:
 * the reference is verified again with Paystack's API before anything is recorded.
 */
export async function POST(req: Request) {
  const cfg = paymentConfig();
  if (!cfg.enabled) return NextResponse.json({ error: 'Payments are not enabled.' }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 100_000 || !validWebhookSignature(cfg.secretKey, raw, req.headers.get('x-paystack-signature'))) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  }
  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Invalid body.' }, { status: 400 }); }
  const reference = event.data?.reference;
  if (event.event === 'charge.success' && typeof reference === 'string' && reference.length <= 100) {
    await confirmPayment(reference);
  }
  return NextResponse.json({ received: true });
}
