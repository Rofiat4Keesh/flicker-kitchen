/**
 * MPGS (Mastercard Payment Gateway Services) payments for orders, in test or live mode depending on
 * the merchant profile (see @flicker/db/payments). An order
 * becomes Paid only after the server retrieves the order from MPGS and the amount and currency
 * match the order exactly.
 */
import { randomBytes } from 'node:crypto';
import { notifyAdmins, notifyPaymentReceived } from '@flicker/db/email';
import { checkoutScriptUrl, initiateCheckout, MpgsError, mpgsOutcome, paymentConfig, retrieveOrder, toKobo, type MpgsOrder } from '@flicker/db/payments';
import { HttpError } from './http';
import { prisma } from './prisma';

/** Delivery fee still to be set by staff: the order cannot be paid yet. */
export const AWAITING_FEE = ['QUOTE_REQUESTED', 'TO_BE_CONFIRMED'];
const actor = (testMode: boolean) => (testMode ? 'MPGS (test mode)' : 'MPGS');
const modeNote = (testMode: boolean) => (testMode ? 'MPGS test mode, ' : '');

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

/**
 * Creates an MPGS Hosted Checkout session for an order the caller is allowed to see. The browser
 * then opens the MPGS payment page with Checkout.js using the returned session id.
 */
export async function startPayment(orderNumber: string, baseUrl: string) {
  const cfg = paymentConfig();
  if (!cfg.enabled) throw new HttpError(503, 'Online payment is not available at the moment. Our team will contact you to arrange payment.');
  const order = await prisma.order.findUnique({ where: { orderNumber } });
  if (!order) throw new HttpError(404, 'Order not found.');
  const blocked = payBlockReason(order);
  if (blocked) throw new HttpError(409, blocked);
  const amountMinor = toKobo(order.total);
  // A new MPGS order ID for every attempt (MPGS order IDs must be unique per merchant).
  const reference = `${order.orderNumber}-${randomBytes(4).toString('hex')}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
  await prisma.paymentTransaction.create({ data: { orderId: order.id, provider: 'MPGS', reference, amountMinor, currency: 'NGN', testMode: cfg.testMode } });
  const returnUrl = `${baseUrl}/payments/mpgs/return?ref=${encodeURIComponent(reference)}`;
  try {
    const session = await initiateCheckout(cfg, { orderId: reference, amountMinor, description: `FLICKER order ${order.orderNumber}`, returnUrl });
    await prisma.$transaction([
      prisma.paymentTransaction.update({ where: { reference }, data: { checkoutSessionId: session.sessionId, successIndicator: session.successIndicator } }),
      prisma.order.updateMany({ where: { id: order.id, paymentStatus: { in: ['UNPAID', 'FAILED'] } }, data: { paymentStatus: 'PENDING' } }),
      prisma.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_STARTED', message: `Online payment started (${modeNote(cfg.testMode)}reference ${reference}).`, actor: 'CUSTOMER', actorName: order.contactName } }),
    ]);
    return {
      reference,
      sessionId: session.sessionId,
      scriptUrl: checkoutScriptUrl(cfg),
      cancelUrl: `${baseUrl}/track?order=${encodeURIComponent(order.orderNumber)}&payment=cancelled`,
    };
  } catch (err) {
    await prisma.paymentTransaction.update({ where: { reference }, data: { status: 'FAILED', gatewayResponse: err instanceof Error ? err.message.slice(0, 300) : 'error' } });
    if (err instanceof MpgsError) throw new HttpError(502, 'The payment service could not start the payment. Please try again shortly.');
    throw err;
  }
}

export type ConfirmResult = { orderNumber: string; outcome: 'PAID' | 'ALREADY_PAID' | 'FAILED' | 'PENDING' | 'MISMATCH' | 'ORDER_CLOSED' };

/**
 * Retrieves an MPGS order and records the verified result. Safe to call many times (return page,
 * notification, retries): an order is marked paid at most once. The browser's resultIndicator is
 * only recorded for staff; the decision is always MPGS's own order status.
 */
export async function confirmPayment(reference: string, resultIndicator?: string | null): Promise<ConfirmResult | null> {
  const result = await verifyPayment(reference, resultIndicator);
  if (result?.outcome === 'PAID') {
    const order = await prisma.order.findUnique({ where: { orderNumber: result.orderNumber }, select: { id: true, paymentTestMode: true, items: { select: { product: { select: { supplierId: true } } } } } });
    if (order) {
      notifyPaymentReceived(order.id);
      const supplierItems = order.items.some((i) => i.product.supplierId);
      notifyAdmins({
        subject: `Payment received for order ${result.orderNumber}${order.paymentTestMode ? ' (test mode)' : ''}`,
        lines: [order.paymentTestMode ? `Order ${result.orderNumber} has been paid through MPGS in TEST MODE (no money was taken).` : `Order ${result.orderNumber} has been paid through MPGS (live payment).`, ...(supplierItems ? ['It contains supplier items: review and approve the supplier order in the Admin Portal. Nothing is sent to the supplier until an admin approves it.'] : [])],
        adminPath: `/orders/${order.id}`, dedupeKey: `admin-paid:${order.id}`, orderId: order.id,
      });
    }
  }
  return result;
}

async function verifyPayment(reference: string, resultIndicator?: string | null): Promise<ConfirmResult | null> {
  const cfg = paymentConfig();
  if (!cfg.enabled) throw new HttpError(503, 'Online payment is not available.');
  const txn = await prisma.paymentTransaction.findUnique({ where: { reference }, include: { order: { select: { orderNumber: true } } } });
  if (!txn || txn.provider !== 'MPGS') return null;
  if (txn.status === 'SUCCESSFUL') return { orderNumber: txn.order.orderNumber, outcome: 'ALREADY_PAID' };
  let o: MpgsOrder;
  try {
    o = await retrieveOrder(cfg, reference);
  } catch (err) {
    if (err instanceof MpgsError) return { orderNumber: txn.order.orderNumber, outcome: 'PENDING' };
    throw err;
  }
  const indicator = resultIndicator && txn.successIndicator ? (resultIndicator === txn.successIndicator ? 'indicator matched' : 'indicator did not match') : null;
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<{ id: string; orderNumber: string; status: string; paymentStatus: string; total: string }[]>`
      SELECT id, "orderNumber", status::text, "paymentStatus"::text, total::text FROM "Order" WHERE id = ${txn.orderId} FOR UPDATE`;
    const current = await tx.paymentTransaction.findUniqueOrThrow({ where: { reference } });
    if (current.status === 'SUCCESSFUL') return { orderNumber: order.orderNumber, outcome: 'ALREADY_PAID' as const };
    const last = o.transaction?.[o.transaction.length - 1];
    const summary = [o.status ?? o.result ?? 'unknown', last?.response?.gatewayCode, indicator].filter(Boolean).join(', ');
    const base = { verifiedAt: new Date(), channel: last?.sourceOfFunds?.type?.slice(0, 40) ?? null, gatewayResponse: summary.slice(0, 300) };
    const outcome = mpgsOutcome(o, { orderId: reference, amountMinor: current.amountMinor });
    if (outcome === 'FAILED' || outcome === 'PENDING') {
      await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: outcome } });
      if (outcome === 'FAILED') {
        await tx.order.updateMany({ where: { id: order.id, paymentStatus: 'PENDING' }, data: { paymentStatus: 'FAILED' } });
        await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_FAILED', message: `Online payment was not completed (${o.status ?? 'failed'}). You can try again.`, actor: 'SYSTEM', actorName: actor(current.testMode) } });
      }
      return { orderNumber: order.orderNumber, outcome };
    }
    // Captured at MPGS: amount, currency and order ID must match what we asked for, and the order total must not have changed.
    if (outcome === 'MISMATCH' || toKobo(order.total) !== current.amountMinor) {
      await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: 'FAILED', gatewayResponse: `Amount, currency or order mismatch (MPGS: ${o.amount} ${o.currency}, order ${o.id}).` } });
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_MISMATCH', internal: true, message: `MPGS reported a payment for ${reference} that does not match this order (MPGS ${o.amount} ${o.currency}, expected ${current.amountMinor / 100} NGN). Not marked as paid; check and refund if needed.`, actor: 'SYSTEM', actorName: actor(current.testMode) } });
      return { orderNumber: order.orderNumber, outcome: 'MISMATCH' as const };
    }
    await tx.paymentTransaction.update({ where: { reference }, data: { ...base, status: 'SUCCESSFUL' } });
    if (order.status !== 'PENDING' || order.paymentStatus === 'SUCCESSFUL') {
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_ON_CLOSED_ORDER', internal: true, message: `A payment (${reference}) was confirmed for an order that is ${order.status.toLowerCase()} or already paid. Review and refund if needed.`, actor: 'SYSTEM', actorName: actor(current.testMode) } });
      return { orderNumber: order.orderNumber, outcome: 'ORDER_CLOSED' as const };
    }
    // Test or live is fixed when the payment starts (from the merchant profile) and kept on the transaction.
    await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paymentStatus: 'SUCCESSFUL', paymentReference: reference, paymentProvider: 'MPGS', paymentTestMode: current.testMode, paidAt: new Date() } });
    await tx.orderEvent.create({ data: { orderId: order.id, type: 'PAYMENT_CONFIRMED', message: `Payment of ₦${(current.amountMinor / 100).toLocaleString('en-NG')} confirmed by MPGS${current.testMode ? ' (TEST MODE: no money was taken)' : ''}. Reference ${reference}.`, actor: 'SYSTEM', actorName: actor(current.testMode) } });
    return { orderNumber: order.orderNumber, outcome: 'PAID' as const };
  });
}

/** Public base URL of the shop, for return and cancel addresses. */
export function publicBaseUrl(req: Request) {
  const url = new URL(req.url);
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || url.host;
  return (process.env.PAYMENT_CALLBACK_BASE_URL || `${proto}://${host}`).replace(/\/+$/, '');
}
