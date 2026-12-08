import { NextResponse } from 'next/server';
import { confirmPayment } from '@/lib/payments';

/** Paystack sends the customer back here; the payment is verified server-side before showing the result. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const reference = (url.searchParams.get('reference') ?? url.searchParams.get('trxref') ?? '').slice(0, 100);
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || url.host;
  const base = (process.env.PAYMENT_CALLBACK_BASE_URL || `${proto}://${host}`).replace(/\/+$/, '');
  let result = null;
  try { result = reference ? await confirmPayment(reference) : null; } catch { result = null; }
  if (!result) return NextResponse.redirect(`${base}/track?payment=unknown`, 303);
  return NextResponse.redirect(`${base}/track?order=${encodeURIComponent(result.orderNumber)}&payment=${result.outcome.toLowerCase()}`, 303);
}
