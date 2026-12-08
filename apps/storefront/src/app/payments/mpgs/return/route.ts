import { NextResponse } from 'next/server';
import { confirmPayment, publicBaseUrl } from '@/lib/payments';

/**
 * MPGS returns the customer here after the payment page (with resultIndicator). The result shown is
 * always the order status retrieved from MPGS by the server, never the browser's parameters.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const reference = (url.searchParams.get('ref') ?? '').slice(0, 40);
  const indicator = url.searchParams.get('resultIndicator')?.slice(0, 100) ?? null;
  const base = publicBaseUrl(req);
  let result = null;
  try { result = reference ? await confirmPayment(reference, indicator) : null; } catch { result = null; }
  if (!result) return NextResponse.redirect(`${base}/track?payment=unknown`, 303);
  return NextResponse.redirect(`${base}/track?order=${encodeURIComponent(result.orderNumber)}&payment=${result.outcome.toLowerCase()}`, 303);
}
