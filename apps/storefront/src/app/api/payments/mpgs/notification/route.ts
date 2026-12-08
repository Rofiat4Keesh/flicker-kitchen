import { NextResponse } from 'next/server';
import { paymentConfig, validNotificationSecret } from '@flicker/db/payments';
import { confirmPayment } from '@/lib/payments';

/**
 * MPGS webhook notification. Accepted only with the merchant's notification secret
 * (MPGS_NOTIFICATION_SECRET) in the X-Notification-Secret header; the body is NOT trusted for the
 * result: the order is retrieved from MPGS again before anything is recorded.
 */
export async function POST(req: Request) {
  const cfg = paymentConfig();
  if (!cfg.enabled || !cfg.notificationSecret) return NextResponse.json({ error: 'Notifications are not enabled.' }, { status: 503 });
  if (!validNotificationSecret(cfg.notificationSecret, req.headers.get('x-notification-secret'))) {
    return NextResponse.json({ error: 'Invalid notification secret.' }, { status: 401 });
  }
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: 'Too large.' }, { status: 413 });
  let body: { order?: { id?: unknown } };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Invalid body.' }, { status: 400 }); }
  const reference = body.order?.id;
  if (typeof reference === 'string' && reference.length <= 40) await confirmPayment(reference);
  return NextResponse.json({ received: true });
}
