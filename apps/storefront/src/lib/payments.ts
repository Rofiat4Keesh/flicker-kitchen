/**
 * Paystack sandbox payments for orders. Live payments are not enabled: only test keys are accepted
 * (see @flicker/db/payments). An order becomes Paid only after the server verifies the transaction
 * with Paystack and the amount and currency match the order exactly.
 */
import { randomBytes } from 'node:crypto';
import { initializeTransaction, paymentConfig, PaystackError, toKobo, verifyTransaction, type VerifiedTransaction } from '@flicker/db/payments';
import { HttpError } from './http';
import { prisma } from './prisma';

/** Delivery fee still to be set by staff: the order cannot be paid yet. */
export const AWAITING_FEE = ['QUOTE_REQUESTED', 'TO_BE_CONFIRMED'];

type PayableOrder = { status: string; paymentStatus: string; currency: string; total: { toString(): string }; shippingMethod: string | null };

export function payBlockReason(o: PayableOrder): string | null {
  if (o.status !== 'PENDING') return 'This order can no longer be paid online.';
  if (o.paymentStatus === 'SUCCESSFUL' || o.paymentStatus === 'REFUNDED') return 'This order is already paid.';
  if (o.shippingMethod && AWAITING_FEE.includes(o.shippingMethod)) return 'Our team will confirm the delivery fee first; you can pay once it is set.';
  if (o.currency !== 'NGN') return 'Online payment is only available in naira.';
  if (toKobo(o.total) <= 0) return 'There is nothing to pay on this order.';
  return null;
}

export function paymentsAvailable() {
  return paymentConfig().enabled;
}

/** Starts a Paystack test transaction for an order the caller is allowed to see. */
export async function startPayment(orderNumber: string, callbackBase: string) {
  const cfg = paymentConfig();
  if (!cfg.enabled) throw new HttpError(503, 'Online payment is not available at the moment. Our team will contact you to arrange payment.');
  const order = await prisma.order.findUnique({ where: { orderNumber } });
  if (!order) throw new HttpError(404, 'Order not found.');
  const blocked = payBlockReason(order);
  if (blocked) throw new HttpError(409, blocked);
  if (!order.contactEmail) throw new HttpError(409, 'This order has no email address for the payment receipt.');
  const amountMinor = toKobo(order.total);
  const reference = `${order.orderNumber}-${randomBytes(5).toString('hex')}`.toUpperCase();
  await prisma.paymentTransaction.create({ data: { orderId: order.id, provider: 'PAYSTACK', reference, amountMinor, currency: 'NGN', testMode: cfg.testMode } });
  try {
    const init = await initializeTransaction(cfg, { email: order.contactEmail, amountMinor, reference, callbackUrl: `${callbackBase}/payments/paystack/callback`, orderNumber: order.orderNumber });
    if (!/^https:\/\//.test(init.authorization_url) && !process.env.PAYSTACK_BASE_URL) throw new PaystackError(502, 'Unexpected payment page address.');
    await prisma.$transaction([
      prisma.paymentTransaction.update({ where: { reference }, data: { authorizationUrl: init.authorization_url } }),
      prisma.order.updateMany({ where: { id: order.id, paymentStatus: { in: ['UNPAID', 'FAILED'] } }, data: { paymentStatus: 'PENDING' } }),
      prisma.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_STARTED', message: `Online payment started (Paystack test mode, reference ${reference}).`, actor: 'CUSTOMER', actorName: order.contactName } }),
    ]);
    return { authorizationUrl: init.authorization_url, reference };
  } catch (err) {
    await prisma.paymentTransaction.update({ where: { reference }, data: { status: 'FAILED', gatewayResponse: err instanceof Error ? err.message.slice(0, 300) : 'error' } });
    if (err instanceof PaystackError) throw new HttpError(502, 'The payment service could not start the payment. Please try again shortly.');
    throw err;
  }
}

export type ConfirmResult = { orderNumber: string; outcome: 'PAID' | 'ALREADY_PAID' | 'FAILED' | 'PENDING' | 'MISMATCH' | 'ORDER_CLOSED' };

/**
 * Verifies a reference with Paystack and records the result. Safe to call many times (callback,
 * webhook, retries): an order is marked paid at most once.
 */
export async function confirmPayment(reference: string): Promise<ConfirmResult | null> {
  const cfg = paymentConfig();
  if (!cfg.enabled) throw new HttpError(503, 'Online payment is not available.');
  const txn = await prisma.paymentTransaction.findUnique({ where: { reference }, include: { order: { select: { orderNumber: true } } } });
  if (!txn) return null;
  if (txn.status === 'SUCCESSFUL') return { orderNumber: txn.order.orderNumber, outcome: 'ALREADY_PAID' };
  let v: VerifiedTransaction;
  try {
    v = await verifyTransaction(cfg, reference);
  } catch (err) {
    if (err instanceof PaystackError) return { orderNumber: txn.order.orderNumber, outcome: 'PENDING' };
    throw err;
  }
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<{ id: string; orderNumber: string; status: string; paymentStatus: string; total: string; currency: string }[]>`
      SELECT id, "orderNumber", status::text, "paymentStatus"::text, total::text, currency::text FROM "Order" WHERE id = ${txn.orderId} FOR UPDATE`;
    const current = await tx.paymentTransaction.findUniqueOrThrow({ where: { reference } });
    if (current.status === 'SUCCESSFUL') return { orderNumber: order.orderNumber, outcome: 'ALREADY_PAID' as const };
    const base = { verifiedAt: new Date(), channel: v.channel?.slice(0, 40) ?? null, gatewayResponse: v.gateway_response?.slice(0, 300) ?? null };
    if (v.status !== 'success') {
      const failed = ['failed', 'abandoned', 'reversed'].includes(v.status);
      await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: failed ? 'FAILED' : 'PENDING' } });
      if (failed) {
        await tx.order.updateMany({ where: { id: order.id, paymentStatus: 'PENDING' }, data: { paymentStatus: 'FAILED' } });
        await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_FAILED', message: `Online payment was not completed (${v.status}). You can try again.`, actor: 'SYSTEM', actorName: 'Paystack (test mode)' } });
      }
      return { orderNumber: order.orderNumber, outcome: failed ? 'FAILED' as const : 'PENDING' as const };
    }
    // Paid at Paystack: the amount, currency and reference must match what we asked for.
    if (v.reference !== reference || v.amount !== current.amountMinor || v.currency !== 'NGN' || toKobo(order.total) !== current.amountMinor) {
      await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: 'FAILED', gatewayResponse: `Amount or currency mismatch (paid ${v.amount} ${v.currency}).` } });
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_MISMATCH', internal: true, message: `Paystack reported a payment for ${reference} that does not match this order (paid ${v.amount / 100} ${v.currency}, expected ${current.amountMinor / 100} NGN). Not marked as paid; check and refund if needed.`, actor: 'SYSTEM', actorName: 'Paystack (test mode)' } });
      return { orderNumber: order.orderNumber, outcome: 'MISMATCH' as const };
    }
    await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: 'SUCCESSFUL', testMode: v.domain !== 'live' } });
    if (order.status !== 'PENDING' || order.paymentStatus === 'SUCCESSFUL') {
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_ON_CLOSED_ORDER', internal: true, message: `A payment (${reference}) was confirmed for an order that is ${order.status.toLowerCase()} or already paid. Review and refund if needed.`, actor: 'SYSTEM', actorName: 'Paystack (test mode)' } });
      return { orderNumber: order.orderNumber, outcome: 'ORDER_CLOSED' as const };
    }
    const testMode = v.domain !== 'live';
    await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paymentStatus: 'SUCCESSFUL', paymentReference: reference, paymentProvider: 'PAYSTACK', paymentTestMode: testMode, paidAt: v.paid_at ? new Date(v.paid_at) : new Date() } });
    await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_CONFIRMED', message: `Payment of ₦${(current.amountMinor / 100).toLocaleString('en-NG')} confirmed by Paystack${testMode ? ' (TEST MODE: no money was taken)' : ''}. Reference ${reference}.`, actor: 'SYSTEM', actorName: testMode ? 'Paystack (test mode)' : 'Paystack' } });
    return { orderNumber: order.orderNumber, outcome: 'PAID' as const };
  });
}
