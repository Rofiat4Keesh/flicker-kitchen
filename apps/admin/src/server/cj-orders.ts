/**
 * CJdropshipping supplier orders: approval-gated, direct-to-customer.
 *
 * Safety rules (management decision):
 *  - Only PAID customer orders are ever sent to CJ. Either an admin with `supplierOrders:approve` approves
 *    them, or, while "Automatic supplier ordering" is on (owner instruction, 10 Dec 2026), the Admin server
 *    approves them itself within a few minutes of payment (autoApproveCjOrders). Every approval rule below
 *    (paid, address, live mode needs a real payment) applies to both paths.
 *  - One CJ order per customer order: a unique (order, supplier) record is created at approval inside
 *    a row lock, and every send first claims the record with a conditional update, so a double click,
 *    two admins or a retry can never create two CJ orders. The order number sent to CJ is fixed per
 *    record (CJ refuses a repeat), and a retry first asks CJ whether the order already exists.
 *  - CJ_ORDER_MODE: "sandbox" (default) creates CJ sandbox orders (simulated: nothing is bought or
 *    shipped). "live" creates real CJ orders and additionally requires a real (non-test) customer
 *    payment, so a test payment can never trigger a real supplier order.
 *  - Orders are created with payType 3 (create only, no payment). Paying CJ from the CJ balance happens
 *    only in sandbox (simulated by CJ) or when CJ_SUPPLIER_PAYMENTS=true is set explicitly; otherwise
 *    staff pay the order in their CJ account.
 *  - CJ_SHIP_TO=customer (default): CJ ships straight to the customer's delivery address.
 *  - Approvals, rejections, sends, failures, supplier payments and status changes are audited; status
 *    and tracking updates reach the customer's order page as order history entries.
 */
import { prisma, Prisma, type SupplierOrderStatus } from '@flicker/db';
import { notifyAdmins } from '@flicker/db/email';
import { countryName } from '@flicker/db/countries';
import { dispatchBlockReason } from '@flicker/db/payments';
import { recordAudit, type AuditActor } from './audit';
import { cjCall, CjError, cjConfigured, cjSupplierId, cjSwitchedOff, getCjProduct, getCjSettings } from './cj';
import { notFound, ServiceError } from './errors';
import { updateShipment } from './shipments';

type Tx = Prisma.TransactionClient;

export type CjOrderMode = 'sandbox' | 'live';
export const cjOrderMode = (): CjOrderMode => (process.env.CJ_ORDER_MODE?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox');
export const cjShipTo = (): string => process.env.CJ_SHIP_TO?.trim().toLowerCase() || 'customer';
export const cjSupplierPaymentsEnabled = () => process.env.CJ_SUPPLIER_PAYMENTS?.trim().toLowerCase() === 'true';
/** Supplier payment happens automatically after creation only when simulated (sandbox) or explicitly enabled. */
const paysSupplier = (sandbox: boolean) => sandbox || cjSupplierPaymentsEnabled();

const STUCK_MS = 5 * 60_000;
const OPEN: SupplierOrderStatus[] = ['SUBMITTED', 'PAID', 'SHIPPED'];

export const SUPPLIER_ORDER_LABEL: Record<SupplierOrderStatus, string> = {
  APPROVED: 'Approved, sending', REJECTED: 'Rejected', SUBMITTING: 'Sending to CJ', SUBMITTED: 'Created in CJ (supplier not paid)',
  FAILED: 'Failed, can retry', PAID: 'Supplier paid, processing', SHIPPED: 'Shipped by CJ', DELIVERED: 'Delivered', CANCELLED: 'Cancelled in CJ',
};

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

const orderInclude = {
  items: { include: { product: { select: { id: true, supplierId: true, supplierSku: true, supplierVariantId: true, name: true } } } },
} satisfies Prisma.OrderInclude;
type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

type Address = { fullName?: string; line1?: string; line2?: string | null; city?: string; state?: string; postalCode?: string | null; country?: string };

function cjItems(order: OrderWithItems, supplierId: string) {
  return order.items.filter((i) => i.product.supplierId === supplierId && i.product.supplierSku);
}

/** Why this order cannot be approved now, or null. Checked again inside the approval transaction. */
export function approvalBlock(order: Pick<OrderWithItems, 'status' | 'paymentStatus' | 'paymentTestMode' | 'shippingAddress' | 'contactPhone'>, itemCount: number): string | null {
  if (!cjConfigured()) return cjSwitchedOff() ? 'CJdropshipping is switched off in API & Integrations.' : 'CJdropshipping is not connected (CJ_API_KEY is not set on the Admin Portal service).';
  if (cjShipTo() !== 'customer') return `CJ_SHIP_TO="${cjShipTo()}" is not supported: set CJ_SHIP_TO=customer so CJ ships straight to the customer.`;
  if (itemCount === 0) return 'This order has no CJdropshipping products.';
  if (order.paymentStatus !== 'SUCCESSFUL') return 'Only paid orders can be sent to CJ. This order has no confirmed payment.';
  if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return 'Cancelled or refunded orders cannot be sent to CJ.';
  if (cjOrderMode() === 'live') {
    const gate = dispatchBlockReason(order);
    if (gate) return `CJ is in live mode, which places real supplier orders: ${gate}`;
  }
  const a = (order.shippingAddress ?? {}) as Address;
  const missing = [!a.fullName && 'name', !a.line1 && 'address', !a.city && 'city', !a.country && 'country', !order.contactPhone && 'phone'].filter(Boolean);
  if (missing.length) return `The delivery address is incomplete (${missing.join(', ')}). Update it before sending to CJ.`;
  return null;
}

/** The order's CJ panel for the Admin Portal order page. */
export async function getCjOrderPanel(orderId: string) {
  const supplier = await prisma.supplier.findUnique({ where: { name: 'CJdropshipping' }, select: { id: true } });
  if (!supplier) return null;
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!order) throw notFound('Order');
  const items = cjItems(order, supplier.id);
  if (!items.length) return null;
  const supplierOrder = await prisma.supplierOrder.findUnique({ where: { orderId_supplierId: { orderId, supplierId: supplier.id } } });
  return {
    items: items.map((i) => ({ id: i.id, name: i.productName, quantity: i.quantity, sku: i.product.supplierSku })),
    supplierOrder,
    block: supplierOrder ? null : approvalBlock(order, items.length),
    mode: cjOrderMode(),
    shipTo: cjShipTo(),
    paysSupplier: paysSupplier(cjOrderMode() === 'sandbox'),
  };
}

/** Paid orders with CJ products that no admin has approved or rejected yet, plus recent supplier orders. */
export async function listCjOrderQueue() {
  const supplier = await prisma.supplier.findUnique({ where: { name: 'CJdropshipping' }, select: { id: true } });
  if (!supplier) return { awaiting: [], recent: [] };
  const [awaiting, recent] = await Promise.all([
    prisma.order.findMany({
      where: {
        paymentStatus: 'SUCCESSFUL', status: { notIn: ['CANCELLED', 'REFUNDED'] },
        items: { some: { product: { supplierId: supplier.id } } },
        supplierOrders: { none: { supplierId: supplier.id } },
      },
      orderBy: { paidAt: 'asc' }, take: 100,
      select: { id: true, orderNumber: true, contactName: true, shippingCountry: true, paidAt: true, paymentTestMode: true, total: true, currency: true },
    }),
    prisma.supplierOrder.findMany({ where: { supplierId: supplier.id }, orderBy: { updatedAt: 'desc' }, take: 50, include: { order: { select: { orderNumber: true, contactName: true } } } }),
  ]);
  return { awaiting, recent };
}

export async function cjOrderCounts() {
  const supplier = await prisma.supplier.findUnique({ where: { name: 'CJdropshipping' }, select: { id: true } });
  if (!supplier) return { awaiting: 0, failed: 0 };
  const [awaiting, failed] = await Promise.all([
    prisma.order.count({ where: { paymentStatus: 'SUCCESSFUL', status: { notIn: ['CANCELLED', 'REFUNDED'] }, items: { some: { product: { supplierId: supplier.id } } }, supplierOrders: { none: { supplierId: supplier.id } } } }),
    prisma.supplierOrder.count({ where: { supplierId: supplier.id, status: 'FAILED' } }),
  ]);
  return { awaiting, failed };
}

// ---------------------------------------------------------------------------
// Approve / reject / retry
// ---------------------------------------------------------------------------

async function lockedOrder(tx: Tx, orderId: string) {
  await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!order) throw notFound('Order');
  return order;
}

/** Approves a paid order for CJ and sends it. A second approval is refused (409). */
export async function approveCjOrder(orderId: string, actor: AuditActor) {
  const supplierId = await cjSupplierId();
  const mode = cjOrderMode();
  let so;
  try {
    so = await prisma.$transaction(async (tx) => {
      const order = await lockedOrder(tx, orderId);
      const existing = await tx.supplierOrder.findUnique({ where: { orderId_supplierId: { orderId, supplierId } } });
      if (existing) throw new ServiceError(409, `This order was already ${existing.status === 'REJECTED' ? 'rejected' : 'approved'} for CJ (${SUPPLIER_ORDER_LABEL[existing.status]}).`);
      const items = cjItems(order, supplierId);
      const block = approvalBlock(order, items.length);
      if (block) throw new ServiceError(409, block);
      const created = await tx.supplierOrder.create({
        data: {
          orderId, supplierId, status: 'APPROVED', externalNumber: order.orderNumber, sandbox: mode === 'sandbox', shipTo: 'customer',
          approvedById: actor.id, approvedByName: actor.name, approvedAt: new Date(),
        },
      });
      const what = items.map((i) => `${i.productName} × ${i.quantity}`).join(', ');
      await tx.orderEvent.create({ data: { orderId, type: 'SUPPLIER_APPROVED', message: `Approved for CJdropshipping${mode === 'sandbox' ? ' (sandbox: simulated, not fulfilled)' : ''}: ${what}.`, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
      await recordAudit(tx, actor, { action: 'cj.order.approve', entityType: 'Order', entityId: orderId, summary: `Order ${order.orderNumber}: approved for CJdropshipping (${mode}; ship to customer; ${what}).` });
      return created;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ServiceError(409, 'This order was already approved for CJ.');
    throw e;
  }
  return submitCjOrder(so.id, actor);
}

/** Rejects a paid order for CJ (nothing is sent). Allowed before the order reaches CJ. */
export async function rejectCjOrder(orderId: string, reason: string, actor: AuditActor) {
  const supplierId = await cjSupplierId();
  return prisma.$transaction(async (tx) => {
    const order = await lockedOrder(tx, orderId);
    if (!cjItems(order, supplierId).length) throw new ServiceError(409, 'This order has no CJdropshipping products.');
    const existing = await tx.supplierOrder.findUnique({ where: { orderId_supplierId: { orderId, supplierId } } });
    let so;
    if (!existing) {
      so = await tx.supplierOrder.create({ data: { orderId, supplierId, status: 'REJECTED', externalNumber: order.orderNumber, sandbox: cjOrderMode() === 'sandbox', shipTo: cjShipTo(), rejectedByName: actor.name, rejectReason: reason } });
    } else {
      // Only before CJ has the order (never approved, or every send failed).
      const r = await tx.supplierOrder.updateMany({ where: { id: existing.id, status: { in: ['FAILED'] }, externalId: null }, data: { status: 'REJECTED', rejectedByName: actor.name, rejectReason: reason } });
      if (r.count === 0) throw new ServiceError(409, `This order cannot be rejected now: ${SUPPLIER_ORDER_LABEL[existing.status]}.`);
      so = await tx.supplierOrder.findUniqueOrThrow({ where: { id: existing.id } });
    }
    await tx.orderEvent.create({ data: { orderId, type: 'SUPPLIER_REJECTED', message: `Not sent to CJdropshipping: ${reason}`, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    await recordAudit(tx, actor, { action: 'cj.order.reject', entityType: 'Order', entityId: orderId, summary: `Order ${order.orderNumber}: rejected for CJdropshipping. Reason: ${reason}` });
    return so;
  });
}

/** Sends again after a failure (or a send that was interrupted for over 5 minutes). */
export async function retryCjOrder(orderId: string, actor: AuditActor) {
  const supplierId = await cjSupplierId();
  const so = await prisma.supplierOrder.findUnique({ where: { orderId_supplierId: { orderId, supplierId } } });
  if (!so) throw new ServiceError(409, 'This order has not been approved for CJ.');
  if (so.status === 'SUBMITTED' && !so.supplierPaidAt && paysSupplier(so.sandbox)) return payCjOrder(so.id, actor);
  return submitCjOrder(so.id, actor);
}

// ---------------------------------------------------------------------------
// Sending to CJ
// ---------------------------------------------------------------------------

type CjDetail = { orderId?: string; orderNum?: string; shipmentOrderId?: string; orderStatus?: string; trackNumber?: string | null; logisticName?: string | null };

async function findCjOrder(id: string): Promise<CjDetail | null> {
  try {
    const d = await cjCall<CjDetail | null>('GET', '/shopping/order/getOrderDetail', { query: { orderId: id } });
    return d && d.orderId ? d : null;
  } catch (e) {
    if (e instanceof CjError && e.status === 502 && e.cjCode !== undefined && e.cjCode !== 429) return null; // not found
    throw e;
  }
}

async function variantId(item: OrderWithItems['items'][number]): Promise<string> {
  if (item.product.supplierVariantId) return item.product.supplierVariantId;
  const p = await getCjProduct({ variantSku: item.product.supplierSku! });
  const v = p.variants.find((x) => x.sku === item.product.supplierSku);
  if (!v) throw new ServiceError(409, `"${item.productName}" is no longer offered by CJdropshipping (${item.product.supplierSku}).`);
  await prisma.product.update({ where: { id: item.product.id }, data: { supplierVariantId: v.vid } });
  return v.vid;
}

async function cheapestLogistic(from: string, to: string, products: { vid: string; quantity: number }[]): Promise<string> {
  const options = await cjCall<{ logisticName: string; logisticPrice: number; logisticAging?: string }[]>('POST', '/logistic/freightCalculate', { body: { startCountryCode: from, endCountryCode: to, products } });
  const best = (options ?? []).filter((o) => o.logisticName).sort((a, b) => Number(a.logisticPrice) - Number(b.logisticPrice))[0];
  if (!best) throw new ServiceError(409, `CJdropshipping offers no shipping method from ${from} to ${to} for these items.`);
  return best.logisticName;
}

/** Customer delivery details sent to CJ (CJ_SHIP_TO=customer). */
export function cjShippingFields(order: Pick<OrderWithItems, 'shippingAddress' | 'contactPhone' | 'contactEmail' | 'contactName'>) {
  const a = (order.shippingAddress ?? {}) as Address;
  const code = (a.country || 'NG').toUpperCase();
  return {
    shippingCountryCode: code,
    shippingCountry: countryName(code),
    shippingProvince: a.state || a.city || '',
    shippingCity: a.city || '',
    shippingAddress: a.line1 || '',
    shippingAddress2: a.line2 || undefined,
    shippingZip: a.postalCode || undefined,
    shippingPhone: order.contactPhone || '',
    shippingCustomerName: a.fullName || order.contactName || '',
    email: order.contactEmail || undefined,
  };
}

async function submitCjOrder(soId: string, actor: AuditActor) {
  // Claim the record: only one send can run at a time, and never after CJ has the order.
  const claimed = await prisma.supplierOrder.updateMany({
    where: { id: soId, externalId: null, OR: [{ status: { in: ['APPROVED', 'FAILED'] } }, { status: 'SUBMITTING', updatedAt: { lt: new Date(Date.now() - STUCK_MS) } }] },
    data: { status: 'SUBMITTING', attempts: { increment: 1 }, lastError: null },
  });
  if (claimed.count === 0) {
    const cur = await prisma.supplierOrder.findUnique({ where: { id: soId }, select: { status: true } });
    throw new ServiceError(409, `This order cannot be sent to CJ now (${cur ? SUPPLIER_ORDER_LABEL[cur.status] : 'not found'}).`);
  }
  const so = await prisma.supplierOrder.findUniqueOrThrow({ where: { id: soId } });
  const order = await prisma.order.findUniqueOrThrow({ where: { id: so.orderId }, include: orderInclude });
  const items = cjItems(order, so.supplierId);
  let request: Record<string, unknown> | null = null;
  try {
    const block = approvalBlock(order, items.length);
    if (block) throw new ServiceError(409, block);
    // A retry first checks whether an earlier attempt reached CJ (e.g. the connection dropped after CJ created it).
    let cj = so.attempts > 1 ? await findCjOrder(so.externalNumber) : null;
    if (!cj) {
      const settings = await getCjSettings();
      const products: { vid: string; quantity: number; storeLineItemId: string }[] = [];
      for (const i of items) products.push({ vid: await variantId(i), quantity: i.quantity, storeLineItemId: i.id });
      const ship = cjShippingFields(order);
      const logisticName = settings.logisticName ?? (await cheapestLogistic(settings.fromCountryCode, ship.shippingCountryCode, products.map(({ vid, quantity }) => ({ vid, quantity }))));
      request = {
        orderNumber: so.externalNumber, ...ship, logisticName, fromCountryCode: settings.fromCountryCode,
        payType: 3, isSandbox: so.sandbox ? 1 : 0, remark: `Flicker Kitchen order ${order.orderNumber}`, products,
      };
      try {
        cj = await cjCall<CjDetail>('POST', '/shopping/order/createOrderV2', { body: request });
      } catch (e) {
        // CJ refuses a repeated order number: the order is already there, so adopt it instead of failing.
        if (e instanceof CjError && /ORDER_CODE_EXIST|already exist/i.test(e.message)) cj = await findCjOrder(so.externalNumber);
        else throw e;
      }
      if (!cj?.orderId) throw new CjError('CJdropshipping did not return an order id.');
      cj.logisticName ??= logisticName;
    }
    const customerVisible = dispatchBlockReason(order) === null;
    await prisma.$transaction(async (tx) => {
      await tx.supplierOrder.update({
        where: { id: so.id },
        data: {
          status: 'SUBMITTED', externalId: String(cj!.orderId), externalPayId: cj!.shipmentOrderId ? String(cj!.shipmentOrderId) : null,
          externalStatus: cj!.orderStatus ?? null, logisticName: cj!.logisticName ?? null, trackingNumber: cj!.trackNumber || null,
          ...(request ? { request: request as Prisma.InputJsonValue } : {}), lastError: null,
        },
      });
      const shipmentId = await createCjShipment(tx, order, items, so.supplierId, cj!.logisticName ?? null, actor);
      if (shipmentId) await tx.supplierOrder.update({ where: { id: so.id }, data: { shipmentId } });
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'SUPPLIER_SUBMITTED', message: `CJdropshipping order ${cj!.orderId} created${so.sandbox ? ' in the CJ SANDBOX (simulated)' : ''}; ships directly to the customer${cj!.logisticName ? ` by ${cj!.logisticName}` : ''}.`, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
      if (customerVisible) {
        await tx.orderEvent.create({ data: { orderId: order.id, type: 'FULFILMENT_STARTED', message: 'Your order has been passed to our fulfilment partner and is being prepared for dispatch.', actor: 'SYSTEM', actorName: actor.name } });
        const moved = await tx.order.updateMany({ where: { id: order.id, status: 'PAID' }, data: { status: 'PROCESSING' } });
        if (moved.count) await tx.orderEvent.create({ data: { orderId: order.id, type: 'STATUS_PROCESSING', message: 'Status changed from Paid to Processing.', actor: 'SYSTEM', actorName: actor.name } });
      }
      await recordAudit(tx, actor, { action: 'cj.order.submit', entityType: 'Order', entityId: order.id, summary: `Order ${order.orderNumber}: CJ order ${cj!.orderId} created (${so.sandbox ? 'sandbox' : 'LIVE'}, attempt ${so.attempts}, ship to ${countryName((order.shippingAddress as Address).country ?? 'NG')}${cj!.logisticName ? `, ${cj!.logisticName}` : ''}). Supplier not yet paid.` });
    });
  } catch (e) {
    const message = (e instanceof Error ? e.message : 'Unknown error').slice(0, 500);
    await prisma.$transaction(async (tx) => {
      await tx.supplierOrder.updateMany({ where: { id: so.id, status: 'SUBMITTING' }, data: { status: 'FAILED', lastError: message, ...(request ? { request: request as Prisma.InputJsonValue } : {}) } });
      await tx.orderEvent.create({ data: { orderId: order.id, type: 'SUPPLIER_FAILED', message: `Sending to CJdropshipping failed (attempt ${so.attempts}): ${message}`, internal: true, actor: 'SYSTEM', actorName: actor.name } });
      await recordAudit(tx, actor, { action: 'cj.order.failed', entityType: 'Order', entityId: order.id, summary: `Order ${order.orderNumber}: sending to CJ failed (attempt ${so.attempts}): ${message}` });
    });
    notifyAdmins({ subject: `Supplier order failed for ${order.orderNumber}`, lines: [`Sending order ${order.orderNumber} to CJdropshipping failed (attempt ${so.attempts}).`, `Reason: ${message}`, 'Open the order to retry or reject the supplier order.'], adminPath: `/orders/${order.id}`, dedupeKey: `admin-cj-failed:${so.id}:${so.attempts}`, orderId: order.id });
    if (e instanceof ServiceError) throw e;
    throw new CjError(message);
  }
  if (paysSupplier(so.sandbox)) {
    try {
      await payCjOrder(so.id, actor);
    } catch {
      /* recorded on the supplier order; staff can retry payment */
    }
  }
  return prisma.supplierOrder.findUniqueOrThrow({ where: { id: so.id } });
}

/** One parcel for the CJ items (quantities not already in another parcel), shipped by CJ to the customer. */
async function createCjShipment(tx: Tx, order: OrderWithItems, items: OrderWithItems['items'], supplierId: string, logisticName: string | null, actor: AuditActor) {
  await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
  const rows = await tx.shipmentItem.findMany({ where: { shipment: { orderId: order.id, status: { not: 'CANCELLED' } } }, select: { orderItemId: true, quantity: true } });
  const done = new Map<string, number>();
  for (const r of rows) done.set(r.orderItemId, (done.get(r.orderItemId) ?? 0) + r.quantity);
  const lines = items.map((i) => ({ orderItemId: i.id, quantity: i.quantity - (done.get(i.id) ?? 0), name: i.productName })).filter((l) => l.quantity > 0);
  if (!lines.length) return null;
  const last = await tx.shipment.aggregate({ where: { orderId: order.id }, _max: { sequence: true } });
  const sequence = (last._max.sequence ?? 0) + 1;
  const sh = await tx.shipment.create({
    data: {
      orderId: order.id, sequence, supplierId, carrierName: logisticName ? logisticName.slice(0, 80) : 'International courier',
      note: 'Shipped directly to the customer by CJdropshipping (supplier order).', createdByName: actor.name,
      items: { create: lines.map(({ orderItemId, quantity }) => ({ orderItemId, quantity })) },
    },
  });
  await tx.orderEvent.create({ data: { orderId: order.id, type: 'SHIPMENT_CREATED', message: `Parcel ${sequence} is being prepared: ${lines.map((l) => `${l.name} × ${l.quantity}`).join(', ')}.`, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
  return sh.id;
}

/** Pays CJ for a created order: simulated in sandbox; real only with CJ_SUPPLIER_PAYMENTS=true. */
async function payCjOrder(soId: string, actor: AuditActor) {
  const so = await prisma.supplierOrder.findUniqueOrThrow({ where: { id: soId }, include: { order: { select: { orderNumber: true } } } });
  if (!paysSupplier(so.sandbox)) throw new ServiceError(409, 'Supplier payments are off (CJ_SUPPLIER_PAYMENTS is not true). Pay this order in your CJ account.');
  if (so.status !== 'SUBMITTED' || so.supplierPaidAt || !so.externalPayId) throw new ServiceError(409, `This CJ order cannot be paid now (${SUPPLIER_ORDER_LABEL[so.status]}).`);
  try {
    await cjCall('POST', '/shopping/pay/payBalanceV2', { body: { shipmentOrderId: so.externalPayId } });
  } catch (e) {
    const message = (e instanceof Error ? e.message : 'failed').slice(0, 500);
    await prisma.supplierOrder.update({ where: { id: so.id }, data: { lastError: `Supplier payment failed: ${message}` } });
    await recordAudit(prisma, actor, { action: 'cj.order.pay_failed', entityType: 'Order', entityId: so.orderId, summary: `Order ${so.order.orderNumber}: CJ ${so.sandbox ? 'sandbox ' : ''}supplier payment failed: ${message}` });
    throw e;
  }
  const r = await prisma.supplierOrder.updateMany({ where: { id: so.id, status: 'SUBMITTED', supplierPaidAt: null }, data: { status: 'PAID', supplierPaidAt: new Date(), lastError: null } });
  if (r.count) {
    await prisma.orderEvent.create({ data: { orderId: so.orderId, type: 'SUPPLIER_PAID', message: so.sandbox ? 'CJ sandbox payment simulated (no money moved).' : `CJdropshipping paid from the CJ balance for order ${so.externalId}.`, internal: true, actor: 'ADMIN', actorId: actor.id, actorName: actor.name } });
    await recordAudit(prisma, actor, { action: 'cj.order.pay', entityType: 'Order', entityId: so.orderId, summary: `Order ${so.order.orderNumber}: ${so.sandbox ? 'simulated sandbox payment' : 'REAL supplier payment from CJ balance'} for CJ order ${so.externalId}.` });
  }
  return prisma.supplierOrder.findUniqueOrThrow({ where: { id: so.id } });
}

// ---------------------------------------------------------------------------
// Status and tracking sync
// ---------------------------------------------------------------------------

function mapCjStatus(s: string | undefined | null): SupplierOrderStatus | null {
  switch ((s ?? '').toUpperCase()) {
    case 'CREATED': case 'IN_CART': case 'UNPAID': return 'SUBMITTED';
    case 'PENDING': case 'PROCESSING': case 'UNSHIPPED': return 'PAID';
    case 'SHIPPED': return 'SHIPPED';
    case 'DELIVERED': return 'DELIVERED';
    case 'CANCELLED': return 'CANCELLED';
    default: return null;
  }
}

const RANK: Partial<Record<SupplierOrderStatus, number>> = { SUBMITTED: 1, PAID: 2, SHIPPED: 3, DELIVERED: 4, CANCELLED: 5 };

export type CjOrderSyncResult = { checked: number; changed: number; failed: { orderNumber: string; error: string }[] };

/** Pulls status and tracking from CJ for open supplier orders (one order, or up to 30 oldest-synced). */
export async function syncCjOrders(actor: AuditActor, onlyOrderId?: string): Promise<CjOrderSyncResult> {
  const list = await prisma.supplierOrder.findMany({
    where: { status: { in: OPEN }, externalId: { not: null }, ...(onlyOrderId ? { orderId: onlyOrderId } : {}) },
    orderBy: { lastSyncedAt: { sort: 'asc', nulls: 'first' } }, take: 30,
    include: { order: { select: { orderNumber: true, paymentStatus: true, paymentTestMode: true } }, shipment: { select: { id: true, status: true, trackingNumber: true } } },
  });
  const result: CjOrderSyncResult = { checked: 0, changed: 0, failed: [] };
  for (const so of list) {
    try {
      const d = await findCjOrder(so.externalId!);
      if (!d) throw new Error('CJ no longer returns this order');
      let to = mapCjStatus(d.orderStatus);
      if (to && (RANK[to] ?? 0) < (RANK[so.status] ?? 0)) to = null; // never move backwards
      const tracking = d.trackNumber?.trim() || null;
      const trackingChanged = !!tracking && tracking !== so.trackingNumber;
      const statusChanged = !!to && to !== so.status;
      await prisma.supplierOrder.update({
        where: { id: so.id },
        data: { externalStatus: d.orderStatus ?? so.externalStatus, lastSyncedAt: new Date(), ...(statusChanged ? { status: to! } : {}), ...(to === 'PAID' && !so.supplierPaidAt ? { supplierPaidAt: new Date() } : {}), ...(tracking ? { trackingNumber: tracking } : {}), ...(d.logisticName ? { logisticName: d.logisticName } : {}) },
      });
      result.checked++;
      if (!statusChanged && !trackingChanged) continue;
      result.changed++;
      await recordAudit(prisma, actor, { action: 'cj.order.sync', entityType: 'Order', entityId: so.orderId, summary: `Order ${so.order.orderNumber}: CJ ${so.externalId} ${statusChanged ? `${SUPPLIER_ORDER_LABEL[so.status]} → ${SUPPLIER_ORDER_LABEL[to!]}` : 'status unchanged'}${trackingChanged ? `; tracking ${tracking}` : ''}.` });
      await applyToShipment(so, to, tracking, d.logisticName ?? so.logisticName, actor);
    } catch (e) {
      result.failed.push({ orderNumber: so.order.orderNumber, error: e instanceof Error ? e.message : 'failed' });
      if (e instanceof CjError && e.cjCode === 429) break;
    }
  }
  return result;
}

async function applyToShipment(
  so: { id: string; orderId: string; sandbox: boolean; order: { paymentStatus: string; paymentTestMode: boolean }; shipment: { id: string; status: string; trackingNumber: string | null } | null },
  to: SupplierOrderStatus | null, tracking: string | null, logisticName: string | null, actor: AuditActor,
) {
  const label = to ? SUPPLIER_ORDER_LABEL[to] : 'tracking update';
  // Test-paid orders never show the customer a dispatch (same rule as the rest of the Admin Portal).
  const gate = dispatchBlockReason(so.order);
  if (!so.shipment || gate) {
    await prisma.orderEvent.create({ data: { orderId: so.orderId, type: 'SUPPLIER_UPDATE', message: `CJdropshipping: ${label}${tracking ? `, tracking ${tracking}` : ''}${gate ? ' (not shown to the customer: test payment)' : ''}.`, internal: true, actor: 'SYSTEM', actorName: actor.name } });
    return;
  }
  const carrierName = logisticName ? logisticName.slice(0, 80) : undefined;
  const sh = so.shipment;
  if (to === 'CANCELLED') {
    if (sh.status === 'PENDING' || sh.status === 'PACKED') await updateShipment(so.orderId, sh.id, { status: 'CANCELLED' }, actor);
    await prisma.orderEvent.create({ data: { orderId: so.orderId, type: 'SUPPLIER_CANCELLED', message: 'CJdropshipping cancelled this order. Decide on a re-order or refund.', internal: true, actor: 'SYSTEM', actorName: actor.name } });
    return;
  }
  if ((to === 'SHIPPED' || to === 'DELIVERED') && (sh.status === 'PENDING' || sh.status === 'PACKED')) {
    await updateShipment(so.orderId, sh.id, { status: 'SHIPPED', trackingNumber: tracking ?? undefined, carrierName }, actor);
    if (to === 'DELIVERED') await updateShipment(so.orderId, sh.id, { status: 'DELIVERED' }, actor);
    return;
  }
  if (to === 'DELIVERED' && sh.status === 'SHIPPED') {
    await updateShipment(so.orderId, sh.id, { status: 'DELIVERED', ...(tracking && tracking !== sh.trackingNumber ? { trackingNumber: tracking } : {}) }, actor);
    return;
  }
  if (tracking && tracking !== sh.trackingNumber) {
    await updateShipment(so.orderId, sh.id, { trackingNumber: tracking, carrierName }, actor);
    await prisma.orderEvent.create({ data: { orderId: so.orderId, type: 'TRACKING_UPDATED', message: `Tracking number for your parcel: ${tracking}${carrierName ? ` (${carrierName})` : ''}.`, actor: 'SYSTEM', actorName: actor.name } });
  }
}

// ---------------------------------------------------------------------------
// Automatic supplier ordering
// ---------------------------------------------------------------------------

export const AUTO_ORDER_ACTOR: AuditActor = { id: null, name: 'Automatic supplier ordering' };
const AUTO_BATCH = 10;
let autoRunning = false;

/**
 * Sends paid orders that are waiting for CJ, when automatic ordering is on. Uses the same approveCjOrder
 * path as an admin (row lock, one CJ order per order, approval rules), so it can run alongside manual
 * approvals and repeated runs never duplicate an order. Orders the rules refuse stay in the queue for staff.
 */
export async function autoApproveCjOrders(): Promise<{ enabled: boolean; sent: number; skipped: { orderNumber: string; reason: string }[] }> {
  const { autoOrder } = await getCjSettings();
  if (!autoOrder || !cjConfigured()) return { enabled: autoOrder, sent: 0, skipped: [] };
  if (autoRunning) return { enabled: true, sent: 0, skipped: [] };
  autoRunning = true;
  try {
    const { awaiting } = await listCjOrderQueue();
    let sent = 0;
    const skipped: { orderNumber: string; reason: string }[] = [];
    for (const o of awaiting.slice(0, AUTO_BATCH)) {
      try {
        await approveCjOrder(o.id, AUTO_ORDER_ACTOR);
        sent++;
      } catch (e) {
        skipped.push({ orderNumber: o.orderNumber, reason: e instanceof Error ? e.message : 'failed' });
      }
    }
    return { enabled: true, sent, skipped };
  } finally {
    autoRunning = false;
  }
}
