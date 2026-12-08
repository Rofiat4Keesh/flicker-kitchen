/**
 * Order status rules for the Admin Portal.
 *
 * Live payments are disabled, so admins can only move orders through FULFILMENT steps.
 * PAID and REFUNDED are payment outcomes: they may only be set by a verified payment-provider
 * integration (not yet approved), never manually from the Admin Portal.
 */
import type { OrderStatus, PaymentStatus } from '@flicker/db';
import { dispatchBlockReason } from '@flicker/db/payments';

export const ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CANCELLED'],
  PAID: ['PROCESSING'],
  PROCESSING: ['SHIPPED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

/** Returns null when allowed, otherwise a human-readable reason. */
export function checkTransition(from: OrderStatus, to: OrderStatus, paymentStatus: PaymentStatus, paymentTestMode = false): string | null {
  if (to === 'PAID' || to === 'REFUNDED') return 'Payment statuses can only be set by verified payment processing (Paystack), never by hand.';
  if (from === to) return 'The order already has this status.';
  if (!ADMIN_TRANSITIONS[from].includes(to)) return `An order cannot move from ${from} to ${to}.`;
  if (to === 'CANCELLED' && (paymentStatus === 'SUCCESSFUL' || paymentStatus === 'PENDING')) {
    return 'This order has a payment in progress or completed. Cancelling it requires a refund decision, which is not enabled.';
  }
  if ((to === 'PROCESSING' || to === 'SHIPPED' || to === 'DELIVERED')) {
    const blocked = dispatchBlockReason({ paymentStatus, paymentTestMode });
    if (blocked) return blocked;
  }
  return null;
}

export function allowedNextStatuses(from: OrderStatus, paymentStatus: PaymentStatus, paymentTestMode = false): OrderStatus[] {
  return ADMIN_TRANSITIONS[from].filter((to) => checkTransition(from, to, paymentStatus, paymentTestMode) === null);
}
