import { prisma, type OrderStatus, type PaymentStatus, type Prisma } from '@flicker/db';
import { notifyOrderStatus } from '@flicker/db/email';
import { STATUS_LABEL } from '../lib/format';
import { syncProductFromVariants } from '@flicker/db/variants';
import { notFound, ServiceError } from './errors';
import { checkTransition } from './order-rules';

export const ORDERS_PAGE_SIZE = 25;

export async function listOrders(q: { q?: string | null; status?: OrderStatus | null; paymentStatus?: PaymentStatus | null; from?: string | null; to?: string | null; page: number }) {
  const createdAt: Prisma.DateTimeFilter = {};
  if (q.from) createdAt.gte = new Date(`${q.from}T00:00:00+01:00`);
  if (q.to) createdAt.lte = new Date(`${q.to}T23:59:59.999+01:00`);
  const where: Prisma.OrderWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.paymentStatus ? { paymentStatus: q.paymentStatus } : {}),
    ...(q.from || q.to ? { createdAt } : {}),
    ...(q.q
      ? {
          OR: [
            { orderNumber: { contains: q.q, mode: 'insensitive' } },
            { contactEmail: { contains: q.q, mode: 'insensitive' } },
            { contactName: { contains: q.q, mode: 'insensitive' } },
            { contactPhone: { contains: q.q } },
            { customer: { email: { contains: q.q, mode: 'insensitive' } } },
            { customer: { firstName: { contains: q.q, mode: 'insensitive' } } },
            { customer: { lastName: { contains: q.q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: { customer: { select: { id: true, email: true, firstName: true, lastName: true } }, _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * ORDERS_PAGE_SIZE,
      take: ORDERS_PAGE_SIZE,
    }),
  ]);
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)) };
}

export async function getOrder(id: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, email: true, firstName: true, lastName: true, phone: true, passwordHash: true } },
      items: { include: { product: { select: { id: true, slug: true, sku: true, supplierName: true, supplierSku: true } }, variant: { select: { id: true, sku: true, supplierSku: true } } } },
      events: { orderBy: { createdAt: 'asc' } },
      stockMovements: { orderBy: { createdAt: 'asc' }, include: { product: { select: { name: true } } } },
    },
  });
  if (!order) throw notFound('Order');
  // Never expose the password hash: reduce it to a "registered" flag.
  const { customer, ...rest } = order;
  return { ...rest, customer: customer ? { id: customer.id, email: customer.email, firstName: customer.firstName, lastName: customer.lastName, phone: customer.phone, registered: Boolean(customer.passwordHash) } : null };
}

type Actor = { id: string; name: string };

/**
 * Moves an order to a new fulfilment status. Uses a conditional update so concurrent edits cannot skip
 * steps. Every change is recorded in the order history. Cancelling puts deducted stock back exactly once
 * (guarded by the stockDeducted flag) and records the stock movements.
 */
export async function updateOrderStatus(id: string, to: OrderStatus, actor: Actor, extra: { carrier?: string; trackingNumber?: string; note?: string } = {}) {
  const order = await prisma.order.findUnique({ where: { id }, select: { id: true, status: true, paymentStatus: true, paymentTestMode: true } });
  if (!order) throw notFound('Order');
  const problem = checkTransition(order.status, to, order.paymentStatus, order.paymentTestMode);
  if (problem) throw new ServiceError(409, problem);
  const result = await prisma.$transaction(async (tx) => {
    const data: Prisma.OrderUpdateManyMutationInput = { status: to };
    if (to === 'SHIPPED') {
      if (extra.carrier) data.carrier = extra.carrier;
      if (extra.trackingNumber) data.trackingNumber = extra.trackingNumber;
    }
    const result = await tx.order.updateMany({ where: { id, status: order.status, paymentStatus: order.paymentStatus }, data });
    if (result.count === 0) throw new ServiceError(409, 'This order was changed by someone else. Reload and try again.');

    let message = `Status changed from ${STATUS_LABEL[order.status]} to ${STATUS_LABEL[to]}.`;
    if (to === 'SHIPPED' && (extra.carrier || extra.trackingNumber)) message += ` Delivery: ${[extra.carrier, extra.trackingNumber].filter(Boolean).join(' · ')}.`;
    if (to === 'CANCELLED') {
      const restock = await tx.order.updateMany({ where: { id, stockDeducted: true }, data: { stockDeducted: false } });
      if (restock.count === 1) {
        const items = await tx.orderItem.findMany({ where: { orderId: id }, select: { productId: true, variantId: true, quantity: true } });
        for (const it of items) {
          // A variant's stock goes back to that variant (the product's total follows); else to the product.
          const p = it.variantId
            ? await tx.productVariant.update({ where: { id: it.variantId }, data: { stockQuantity: { increment: it.quantity } }, select: { stockQuantity: true } })
            : await tx.product.update({ where: { id: it.productId }, data: { stockQuantity: { increment: it.quantity } }, select: { stockQuantity: true } });
          await tx.stockMovement.create({ data: { productId: it.productId, variantId: it.variantId, change: it.quantity, quantityAfter: p.stockQuantity, reason: 'ORDER_CANCELLED', orderId: id, adminUserId: actor.id } });
        }
        for (const pid of new Set(items.filter((i) => i.variantId).map((i) => i.productId))) await syncProductFromVariants(tx, pid);
        message += ' Stock returned to inventory.';
      }
    }
    await tx.orderEvent.create({ data: { orderId: id, type: `STATUS_${to}`, message, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    if (extra.note) await tx.orderEvent.create({ data: { orderId: id, type: 'NOTE', message: extra.note, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    return tx.order.findUniqueOrThrow({ where: { id }, select: { id: true, orderNumber: true, status: true, paymentStatus: true, carrier: true, trackingNumber: true } });
  });
  if (to === 'SHIPPED' || to === 'DELIVERED') notifyOrderStatus(id, to);
  return result;
}

/** Internal note (Admin Portal only; never shown to the customer). */
export async function addOrderNote(id: string, message: string, actor: Actor) {
  const order = await prisma.order.findUnique({ where: { id }, select: { id: true } });
  if (!order) throw notFound('Order');
  return prisma.orderEvent.create({ data: { orderId: id, type: 'NOTE', message, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
}
