/** Order lookups for customers. Internal notes and supplier data are never returned. */
import { sha256, type SessionCustomer } from './customer-auth';
import { prisma } from './prisma';

const publicOrder = {
  id: true, orderNumber: true, status: true, paymentStatus: true, currency: true, subtotal: true, shippingAmount: true,
  discountAmount: true, total: true, shippingAddress: true, contactEmail: true, contactPhone: true, contactName: true,
  customerNote: true, shippingMethod: true, carrier: true, trackingNumber: true, createdAt: true, updatedAt: true, customerId: true,
  usdRateAtOrder: true, exchangeRateSource: true, exchangeRateObservedAt: true, displayCurrency: true,
  items: { select: { id: true, productName: true, unitPrice: true, quantity: true, lineTotal: true, product: { select: { slug: true, status: true, images: { orderBy: { position: 'asc' as const }, take: 1, select: { url: true, alt: true } } } } } },
  events: { where: { internal: false }, orderBy: { createdAt: 'asc' as const }, select: { id: true, type: true, message: true, createdAt: true } },
} as const;

export function listCustomerOrders(customerId: string) {
  return prisma.order.findMany({
    where: { customerId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, orderNumber: true, status: true, paymentStatus: true, currency: true, total: true, createdAt: true, _count: { select: { items: true } } },
  });
}

/** For the order page: the signed-in owner, or anyone holding the guest link token from checkout. */
export async function findOrderForViewer(orderNumber: string, customer: SessionCustomer | null, guestToken?: string | null) {
  const order = await prisma.order.findUnique({ where: { orderNumber }, select: { ...publicOrder, guestTokenHash: true } });
  if (!order) return null;
  const owner = customer && order.customerId === customer.id;
  const guest = guestToken && order.guestTokenHash && order.guestTokenHash === sha256(guestToken);
  if (!owner && !guest) return null;
  const { guestTokenHash: _omit, ...rest } = order;
  return rest;
}

/** Order tracking by order number + email (same answer for "wrong email" and "no such order"). */
export async function trackOrder(orderNumber: string, email: string) {
  const order = await prisma.order.findUnique({ where: { orderNumber }, select: publicOrder });
  if (!order || order.contactEmail?.toLowerCase() !== email.toLowerCase()) return null;
  return order;
}

export type PublicOrder = NonNullable<Awaited<ReturnType<typeof trackOrder>>>;

export const ORDER_STATUS_TEXT: Record<string, { label: string; help: string }> = {
  PENDING: { label: 'Pending payment', help: 'We have your order (unpaid, nothing charged) and will contact you to confirm the delivery fee and payment.' },
  PAID: { label: 'Payment confirmed', help: 'Your payment has been verified. We are preparing your order.' },
  PROCESSING: { label: 'Being prepared', help: 'Your order is being prepared for dispatch.' },
  SHIPPED: { label: 'On its way', help: 'Your order has been handed to the delivery partner.' },
  DELIVERED: { label: 'Delivered', help: 'Your order has been delivered. Enjoy!' },
  CANCELLED: { label: 'Cancelled', help: 'This order has been cancelled.' },
  REFUNDED: { label: 'Refunded', help: 'This order has been refunded.' },
};

export const PAYMENT_STATUS_TEXT: Record<string, string> = {
  UNPAID: 'Not yet paid', PENDING: 'Payment being verified', SUCCESSFUL: 'Paid', FAILED: 'Payment failed', REFUNDED: 'Refunded',
};

/** Plain, serialisable shape for rendering an order (Decimal → number). */
export type OrderView = {
  orderNumber: string; status: string; paymentStatus: string; currency: 'NGN' | 'USD';
  subtotal: number; shippingAmount: number; discountAmount: number; total: number;
  shippingAddress: Record<string, string | undefined>; contactEmail: string | null; contactPhone: string | null; contactName: string | null;
  customerNote: string | null; shippingMethod: string | null; carrier: string | null; trackingNumber: string | null; createdAt: string;
  /** Rate in effect when the order was placed (NGN per USD), for information only. */
  rateAtOrder: { ngnPerUsd: number; source: string; observedAt: string } | null; displayCurrency: 'NGN' | 'USD' | null;
  items: { id: string; productName: string; unitPrice: number; quantity: number; lineTotal: number; slug: string | null; image: string | null; imageAlt: string }[];
  events: { id: string; type: string; message: string; createdAt: string }[];
};

export function toOrderView(o: PublicOrder): OrderView {
  const n = (d: { toString(): string }) => Number(d.toString());
  return {
    orderNumber: o.orderNumber, status: o.status, paymentStatus: o.paymentStatus, currency: o.currency,
    subtotal: n(o.subtotal), shippingAmount: n(o.shippingAmount), discountAmount: n(o.discountAmount), total: n(o.total),
    shippingAddress: (o.shippingAddress ?? {}) as Record<string, string | undefined>,
    contactEmail: o.contactEmail, contactPhone: o.contactPhone, contactName: o.contactName, customerNote: o.customerNote,
    shippingMethod: o.shippingMethod, carrier: o.carrier, trackingNumber: o.trackingNumber, createdAt: o.createdAt.toISOString(),
    rateAtOrder: o.usdRateAtOrder && o.exchangeRateSource && o.exchangeRateObservedAt
      ? { ngnPerUsd: n(o.usdRateAtOrder), source: o.exchangeRateSource, observedAt: o.exchangeRateObservedAt.toISOString() }
      : null,
    displayCurrency: o.displayCurrency,
    items: o.items.map((i) => ({
      id: i.id, productName: i.productName, unitPrice: n(i.unitPrice), quantity: i.quantity, lineTotal: n(i.lineTotal),
      slug: i.product.status === 'ACTIVE' ? i.product.slug : null, image: i.product.images[0]?.url ?? null, imageAlt: i.product.images[0]?.alt ?? i.productName,
    })),
    events: o.events.map((e) => ({ id: e.id, type: e.type, message: e.message, createdAt: e.createdAt.toISOString() })),
  };
}
