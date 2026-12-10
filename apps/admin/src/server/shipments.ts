/**
 * Shipments: an order can be sent in several parcels (for example from different suppliers or
 * dispatch locations), each with its own courier, tracking number and status.
 *
 * Rules
 *  - The customer's delivery fee is charged once, on the order. Shipments never carry a charge, so
 *    splitting an order can never charge delivery twice.
 *  - An order item can never be allocated to shipments for more than its ordered quantity.
 *  - Parcels can be planned and packed at any time, but only marked shipped or delivered once the
 *    order's payment is confirmed (live payments are disabled, so this is a staff/provider step).
 *  - When every item is in shipped (or delivered) parcels the order moves to Shipped, and when every
 *    parcel is delivered the order moves to Delivered. Each step is recorded in the order history.
 *
 * Delivery quotations: international and oversized orders are placed as QUOTE_REQUESTED; staff enter
 * the agreed fee here before payment, which updates the order total once and records who set it.
 */
import { dispatchBlockReason } from '@flicker/db/payments';
import { notifyShipment } from '@flicker/db/email';
import { prisma, Prisma, type ShipmentStatus } from '@flicker/db';
import type { ShipmentCreateInput, ShipmentUpdateInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';

type Tx = Prisma.TransactionClient;

export const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  PENDING: ['PACKED', 'SHIPPED', 'CANCELLED'],
  PACKED: ['PENDING', 'SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

export const SHIPMENT_LABEL: Record<ShipmentStatus, string> = { PENDING: 'Being prepared', PACKED: 'Packed', SHIPPED: 'Shipped', DELIVERED: 'Delivered', RETURNED: 'Returned', CANCELLED: 'Cancelled' };


function trackingUrl(template: string | null | undefined, tracking: string | null | undefined) {
  if (!template || !tracking) return null;
  return template.replace('{tracking}', encodeURIComponent(tracking));
}

export function listOrderShipments(orderId: string) {
  return prisma.shipment.findMany({
    where: { orderId },
    orderBy: { sequence: 'asc' },
    include: { supplier: { select: { id: true, name: true } }, dispatchLocation: { select: { id: true, name: true, city: true } }, courier: { select: { id: true, name: true } }, items: { include: { orderItem: { select: { id: true, productName: true } } } } },
  });
}

/** Quantity of each order item already in a (non-cancelled) shipment. */
async function allocated(tx: Tx, orderId: string, exceptShipmentId?: string) {
  const rows = await tx.shipmentItem.findMany({ where: { shipment: { orderId, status: { not: 'CANCELLED' }, ...(exceptShipmentId ? { id: { not: exceptShipmentId } } : {}) } }, select: { orderItemId: true, quantity: true } });
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.orderItemId, (m.get(r.orderItemId) ?? 0) + r.quantity);
  return m;
}

export async function createShipment(orderId: string, input: ShipmentCreateInput, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { product: { select: { supplierId: true, dispatchLocationId: true } } } } } });
    if (!order) throw notFound('Order');
    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') throw new ServiceError(409, 'Cancelled or refunded orders cannot be shipped.');
    // Serialise shipment changes for this order so two staff members cannot over-allocate at once.
    await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const byId = new Map(order.items.map((i) => [i.id, i]));
    const done = await allocated(tx, orderId);
    const merged = new Map<string, number>();
    for (const it of input.items) merged.set(it.orderItemId, (merged.get(it.orderItemId) ?? 0) + it.quantity);
    for (const [itemId, qty] of merged) {
      const item = byId.get(itemId);
      if (!item) throw new ServiceError(400, 'An item does not belong to this order.', { items: ['Unknown order item.'] });
      const left = item.quantity - (done.get(itemId) ?? 0);
      if (qty > left) throw new ServiceError(409, `Only ${left} of "${item.productName}" ${left === 1 ? 'is' : 'are'} left to ship.`, { items: [`At most ${left} of "${item.productName}".`] });
    }
    const chosen = [...merged.keys()].map((id) => byId.get(id)!);
    const same = <T,>(vals: T[]) => (vals.length && vals.every((v) => v === vals[0]) ? vals[0] : null);
    const supplierId = input.supplierId ?? same(chosen.map((i) => i.product.supplierId)) ?? null;
    const dispatchLocationId = input.dispatchLocationId ?? same(chosen.map((i) => i.product.dispatchLocationId)) ?? null;
    const courier = input.courierId ? await tx.courier.findUnique({ where: { id: input.courierId } }) : null;
    if (input.courierId && !courier) throw new ServiceError(400, 'Choose an existing courier.', { courierId: ['Unknown courier.'] });
    if (supplierId && !(await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) throw new ServiceError(400, 'Choose an existing supplier.', { supplierId: ['Unknown supplier.'] });
    if (dispatchLocationId && !(await tx.dispatchLocation.findUnique({ where: { id: dispatchLocationId }, select: { id: true } }))) throw new ServiceError(400, 'Choose an existing dispatch location.', { dispatchLocationId: ['Unknown location.'] });
    const last = await tx.shipment.aggregate({ where: { orderId }, _max: { sequence: true } });
    const sequence = (last._max.sequence ?? 0) + 1;
    const shipment = await tx.shipment.create({
      data: {
        orderId, sequence, supplierId, dispatchLocationId, courierId: courier?.id ?? null,
        carrierName: courier ? null : input.carrierName ?? null, trackingNumber: input.trackingNumber ?? null,
        trackingUrl: trackingUrl(courier?.trackingUrlTemplate, input.trackingNumber),
        packageCount: input.packageCount, weightKg: input.weightKg != null ? new Prisma.Decimal(input.weightKg.toFixed(3)) : null,
        note: input.note ?? null, createdByName: actor.name,
        items: { create: [...merged].map(([orderItemId, quantity]) => ({ orderItemId, quantity })) },
      },
    });
    const summary = chosen.map((i) => `${i.productName} × ${merged.get(i.id)}`).join(', ');
    await tx.orderEvent.create({ data: { orderId, type: 'SHIPMENT_CREATED', message: `Parcel ${sequence} is being prepared: ${summary}.`, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    await recordAudit(tx, actor, { action: 'shipment.create', entityType: 'Order', entityId: orderId, summary: `Order ${order.orderNumber}: created parcel ${sequence} (${summary}).` });
    return shipment;
  });
}

export async function updateShipment(orderId: string, shipmentId: string, input: ShipmentUpdateInput, actor: AuditActor) {
  const before = await prisma.shipment.findFirst({ where: { id: shipmentId, orderId }, select: { status: true } });
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const sh = await tx.shipment.findFirst({ where: { id: shipmentId, orderId }, include: { order: { select: { orderNumber: true, status: true, paymentStatus: true, paymentTestMode: true } }, courier: true } });
    if (!sh) throw notFound('Shipment');
    const to = input.status && input.status !== sh.status ? input.status : null;
    if (to) {
      if (!SHIPMENT_TRANSITIONS[sh.status].includes(to)) throw new ServiceError(409, `A parcel cannot move from ${SHIPMENT_LABEL[sh.status]} to ${SHIPMENT_LABEL[to]}.`);
      const blocked = to === 'SHIPPED' || to === 'DELIVERED' ? dispatchBlockReason(sh.order) : null;
      if (blocked) {
        throw new ServiceError(409, blocked);
      }
    }
    const courier = input.courierId !== undefined ? (input.courierId ? await tx.courier.findUnique({ where: { id: input.courierId } }) : null) : sh.courier;
    if (input.courierId && !courier) throw new ServiceError(400, 'Choose an existing courier.', { courierId: ['Unknown courier.'] });
    const tracking = input.trackingNumber !== undefined ? input.trackingNumber ?? null : sh.trackingNumber;
    const now = new Date();
    const updated = await tx.shipment.update({
      where: { id: shipmentId },
      data: {
        ...(to ? { status: to } : {}),
        ...(to === 'SHIPPED' ? { shippedAt: now } : {}),
        ...(to === 'DELIVERED' ? { deliveredAt: now, shippedAt: sh.shippedAt ?? now } : {}),
        courierId: courier?.id ?? null,
        carrierName: courier ? null : input.carrierName !== undefined ? input.carrierName ?? null : sh.carrierName,
        trackingNumber: tracking,
        trackingUrl: trackingUrl(courier?.trackingUrlTemplate, tracking),
        ...(input.packageCount ? { packageCount: input.packageCount } : {}),
        ...(input.note !== undefined ? { note: input.note ?? null } : {}),
      },
    });
    const carrier = courier?.name ?? updated.carrierName;
    if (to) {
      const detail = to === 'SHIPPED' && (carrier || tracking) ? ` (${[carrier, tracking ? `tracking ${tracking}` : null].filter(Boolean).join(', ')})` : '';
      await tx.orderEvent.create({ data: { orderId, type: `SHIPMENT_${to}`, message: `Parcel ${sh.sequence}: ${SHIPMENT_LABEL[to].toLowerCase()}${detail}.`, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    }
    await recordAudit(tx, actor, { action: 'shipment.update', entityType: 'Order', entityId: orderId, summary: `Order ${sh.order.orderNumber}: parcel ${sh.sequence}${to ? ` ${SHIPMENT_LABEL[sh.status]} → ${SHIPMENT_LABEL[to]}` : ' details updated'}${carrier ? `; ${carrier}` : ''}${tracking ? ` ${tracking}` : ''}.` });
    if (to) await syncOrderStatus(tx, orderId, actor);
    return updated;
  });
  // Customer email when the parcel is dispatched or delivered (once per parcel and status).
  if (before && before.status !== updated.status && (updated.status === 'SHIPPED' || updated.status === 'DELIVERED')) notifyShipment(orderId, shipmentId, updated.status);
  return updated;
}

/** Moves the order to Shipped / Delivered when its parcels say so (never backwards). */
async function syncOrderStatus(tx: Tx, orderId: string, actor: AuditActor) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, items: { select: { id: true, quantity: true } }, shipments: { where: { status: { notIn: ['CANCELLED', 'RETURNED'] } }, select: { status: true, items: { select: { orderItemId: true, quantity: true } } } } } });
  const qty = (statuses: ShipmentStatus[]) => {
    const m = new Map<string, number>();
    for (const s of order.shipments.filter((s) => statuses.includes(s.status))) for (const i of s.items) m.set(i.orderItemId, (m.get(i.orderItemId) ?? 0) + i.quantity);
    return m;
  };
  const covers = (m: Map<string, number>) => order.items.every((i) => (m.get(i.id) ?? 0) >= i.quantity);
  let to: 'SHIPPED' | 'DELIVERED' | null = null;
  if (covers(qty(['DELIVERED'])) && order.status === 'SHIPPED') to = 'DELIVERED';
  else if (covers(qty(['SHIPPED', 'DELIVERED'])) && (order.status === 'PAID' || order.status === 'PROCESSING')) to = covers(qty(['DELIVERED'])) ? 'DELIVERED' : 'SHIPPED';
  if (!to) return;
  await tx.order.update({ where: { id: orderId }, data: { status: to } });
  await tx.orderEvent.create({ data: { orderId, type: `STATUS_${to}`, message: to === 'SHIPPED' ? 'All items have been dispatched. Status changed to Shipped.' : 'All parcels have been delivered. Status changed to Delivered.', actor: 'SYSTEM', actorName: actor.name } });
}

/**
 * Sets the delivery fee for an order awaiting a quotation (international, oversized or missing data).
 * Only before payment, and the fee replaces any earlier quote rather than adding to it, so delivery is
 * never charged twice.
 */
export async function setShippingQuote(orderId: string, amount: string, note: string | null | undefined, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { orderNumber: true, status: true, paymentStatus: true, subtotal: true, discountAmount: true, shippingAmount: true, shippingMethod: true, currency: true } });
    if (!o) throw notFound('Order');
    if (o.status !== 'PENDING' || o.paymentStatus !== 'UNPAID') throw new ServiceError(409, 'The delivery fee can only be set before the order is paid.');
    if (!['QUOTE_REQUESTED', 'TO_BE_CONFIRMED', 'STAFF_QUOTED'].includes(o.shippingMethod ?? '')) throw new ServiceError(409, 'This order\'s delivery fee was calculated at checkout and cannot be replaced.');
    const fee = new Prisma.Decimal(amount);
    const total = o.subtotal.sub(o.discountAmount).add(fee);
    await tx.order.update({ where: { id: orderId }, data: { shippingAmount: fee, total, shippingMethod: 'STAFF_QUOTED', shippingQuotedAt: new Date(), shippingQuotedByName: actor.name } });
    const money = `${o.currency === 'NGN' ? '₦' : `${o.currency} `}${Number(amount).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
    await tx.orderEvent.create({ data: { orderId, type: 'SHIPPING_QUOTED', message: `Delivery fee confirmed: ${money}. New order total ${o.currency === 'NGN' ? '₦' : `${o.currency} `}${Number(total.toString()).toLocaleString('en-NG', { maximumFractionDigits: 2 })}.`, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    if (note) await tx.orderEvent.create({ data: { orderId, type: 'NOTE', message: note, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    await recordAudit(tx, actor, { action: 'order.shippingQuote', entityType: 'Order', entityId: orderId, summary: `Order ${o.orderNumber}: delivery fee set to ${money} (was ${o.shippingAmount.toString()}, ${o.shippingMethod}).` });
    return { shippingAmount: fee.toString(), total: total.toString() };
  });
}
