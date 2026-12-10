/**
 * Places an order from the Storefront. Live payment processing is NOT enabled, so orders are
 * created as PENDING / UNPAID and are never shown as paid. The delivery fee comes from the
 * destination zone's staff-entered rates and the products' weight/dimensions (hybrid shipping).
 * When it cannot be calculated it is 0 on the order and confirmed by the Flicker team before payment.
 *
 * Everything happens in one database transaction:
 *  - prices come from the database (never from the browser),
 *  - stock is deducted with a conditional update, so it can never go below zero or be sold twice,
 *  - a StockMovement row is written per product and an OrderEvent records the placement,
 *  - the idempotency key makes retries / double clicks return the same order.
 */
import { ratesSnapshot } from '@flicker/db/rates';
import { notifyAdmins, notifyOrderPlaced } from '@flicker/db/email';
import { currencyConfig } from './currency';
import { countryCodeByName } from '@flicker/db/countries';
import { cjItemsOf, fetchCjFreight, shippingForCart, type CjFreight } from './shipping';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@flicker/db';
import type { z } from 'zod';
import { HttpError } from './http';
import { prisma } from './prisma';
import { newToken, sha256, type SessionCustomer } from './customer-auth';
import type { checkoutInput } from './validation';

type CheckoutInput = z.infer<typeof checkoutInput>;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newOrderNumber(now = new Date()) {
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '');
  const bytes = randomBytes(6);
  let suffix = '';
  for (const b of bytes) suffix += ALPHABET[b % ALPHABET.length];
  return `FK-${ymd}-${suffix}`;
}

export const DELIVERY_NOTE = 'Delivery fee to be confirmed by our team before payment.';

export async function placeOrder(input: CheckoutInput, customer: SessionCustomer | null) {
  // Snapshot of the exchange rates in force now; later rate changes never alter this order.
  const { rates } = await currencyConfig();
  const usd = rates.USD;
  // Retry of the same checkout: return the existing order (no duplicate order, no double stock deduction).
  const previous = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true, orderNumber: true, contactEmail: true } });
  if (previous) {
    if (previous.contactEmail !== input.email) throw new HttpError(409, 'This checkout was already used. Please reload the page.');
    return { orderNumber: previous.orderNumber, guestToken: null, duplicate: true };
  }

  const merged = new Map<string, number>();
  for (const i of input.items) merged.set(i.productId, (merged.get(i.productId) ?? 0) + i.quantity);

  const guestToken = newToken();
  const contactName = `${input.firstName} ${input.lastName}`;

  // CJ freight is fetched before the transaction (a network call must not hold database locks).
  const cjLines = await cjItemsOf([...merged].map(([productId, quantity]) => ({ productId, quantity })));
  const destCountry = countryCodeByName(input.address.country);
  const cjFreight: CjFreight | undefined = cjLines.length && destCountry ? await fetchCjFreight(cjLines, destCountry) : undefined;

  try {
    const order = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: [...merged.keys()] }, status: 'ACTIVE' },
        select: { id: true, name: true, priceAmount: true, priceCurrency: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const missing = [...merged.keys()].filter((id) => !byId.has(id));
      if (missing.length) throw new HttpError(409, 'Some items in your cart are no longer available. Your cart has been updated; please review it.', { items: missing });
      const currencies = new Set(products.map((p) => p.priceCurrency));
      if (currencies.size > 1) throw new HttpError(409, 'Items priced in different currencies must be ordered separately.');
      const currency = products[0].priceCurrency;

      // Customer record: the signed-in account, or a guest record for this email (never attach a guest
      // order to someone else's registered account without them signing in).
      let customerId: string | null = customer?.id ?? null;
      if (!customerId) {
        const existing = await tx.customer.findUnique({ where: { email: input.email }, select: { id: true, passwordHash: true } });
        if (!existing) {
          customerId = (await tx.customer.create({ data: { email: input.email, firstName: input.firstName, lastName: input.lastName, phone: input.phone } })).id;
        } else if (!existing.passwordHash) {
          customerId = existing.id;
          await tx.customer.update({ where: { id: existing.id }, data: { firstName: input.firstName, lastName: input.lastName, phone: input.phone } });
        }
      }

      let subtotal = new Prisma.Decimal(0);
      const items = [...merged].map(([productId, quantity]) => {
        const p = byId.get(productId)!;
        const lineTotal = p.priceAmount.mul(quantity);
        subtotal = subtotal.add(lineTotal);
        return { productId, productName: p.name, unitPrice: p.priceAmount, quantity, lineTotal };
      });

      // Deduct stock atomically; fail the whole order if any product cannot be supplied.
      const short: string[] = [];
      for (const it of items) {
        const r = await tx.product.updateMany({ where: { id: it.productId, stockQuantity: { gte: it.quantity } }, data: { stockQuantity: { decrement: it.quantity } } });
        if (r.count === 0) short.push(it.productName);
      }
      if (short.length) throw new HttpError(409, `Sorry, there is not enough stock for: ${short.join(', ')}. Please reduce the quantity or remove the item.`);

      // Delivery fee: recalculated here from the database, never taken from the browser.
      const countryCode = countryCodeByName(input.address.country)!;
      const shipping = await shippingForCart(items.map((i) => ({ productId: i.productId, quantity: i.quantity })), { country: countryCode, state: input.address.state }, input.deliveryOption, tx, { cjFreight });
      // A preferred courier is kept only if it is one of the active international couriers.
      const preferredCourier = shipping.international && input.preferredCourier
        ? (await tx.courier.findFirst({ where: { name: input.preferredCourier, isActive: true, scope: { in: ['INTERNATIONAL', 'BOTH'] } }, select: { name: true } }))?.name ?? null
        : null;
      const shippingAmount = shipping.status === 'QUOTED' ? new Prisma.Decimal(shipping.fee) : new Prisma.Decimal(0);

      let created;
      for (let attempt = 0; ; attempt++) {
        try {
          created = await tx.order.create({
            data: {
              orderNumber: newOrderNumber(),
              customerId,
              status: 'PENDING',
              paymentStatus: 'UNPAID',
              currency,
              subtotal,
              shippingAmount,
              discountAmount: 0,
              total: subtotal.add(shippingAmount),
              exchangeRateToNgn: currency === 'NGN' ? new Prisma.Decimal(1) : rates[currency] ? new Prisma.Decimal(rates[currency]!.ngnPer.toFixed(6)) : null,
              usdRateAtOrder: usd ? new Prisma.Decimal(usd.ngnPer.toFixed(6)) : null,
              exchangeRateSource: usd ? `${usd.source}${usd.kind === 'AUTOMATIC' ? ' (automatic)' : ''}` : null,
              exchangeRateObservedAt: usd ? new Date(usd.observedAt) : null,
              exchangeRatesAtOrder: ratesSnapshot(rates),
              displayCurrency: input.displayCurrency ?? null,
              shippingAddress: { ...input.address, countryCode },
              shippingCountry: countryCode,
              deliveryOption: shipping.option,
              preferredCourier,
              contactEmail: input.email,
              contactPhone: input.phone,
              contactName,
              customerNote: input.note ?? null,
              // ZONE_RATE: calculated automatically. QUOTE_REQUESTED: international or above the weight bands
              // (staff send a quotation). TO_BE_CONFIRMED: missing data; staff confirm the fee.
              shippingMethod: shipping.status === 'QUOTED' ? 'ZONE_RATE' : shipping.reason === 'INTERNATIONAL' || shipping.reason === 'OVERSIZE' ? 'QUOTE_REQUESTED' : 'TO_BE_CONFIRMED',
              shippingZoneName: shipping.zoneName,
              shippingEstimate: shipping.estimate,
              shippingChargeableKg: shipping.chargeableKg != null ? new Prisma.Decimal(shipping.chargeableKg.toFixed(3)) : null,
              stockDeducted: true,
              idempotencyKey: input.idempotencyKey,
              guestTokenHash: sha256(guestToken),
              items: { create: items },
            },
            select: { id: true, orderNumber: true },
          });
          break;
        } catch (e) {
          // Extremely unlikely order-number collision: retry with a new number.
          if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && String(e.meta?.target).includes('orderNumber')) continue;
          throw e;
        }
      }

      for (const it of items) {
        const after = await tx.product.findUniqueOrThrow({ where: { id: it.productId }, select: { stockQuantity: true } });
        await tx.stockMovement.create({ data: { productId: it.productId, change: -it.quantity, quantityAfter: after.stockQuantity, reason: 'ORDER_PLACED', orderId: created.id } });
      }
      await tx.orderEvent.create({
        data: { orderId: created.id, type: 'ORDER_PLACED', message: `Order placed on the website. Payment: not yet requested. ${shipping.status === 'QUOTED' ? `${shipping.option === 'EXPRESS' ? 'Express delivery' : 'Delivery'} fee ₦${shipping.fee.toLocaleString('en-NG')} (${shipping.zoneName}${shipping.estimate ? `, estimated ${shipping.estimate}` : ''}).` : shipping.reason === 'INTERNATIONAL' ? `International delivery to ${shipping.countryName}: shipping quotation requested.` : shipping.reason === 'OVERSIZE' ? 'Above 20 kg chargeable weight: delivery quotation requested.' : DELIVERY_NOTE}`, actor: 'CUSTOMER', actorId: customerId, actorName: contactName },
      });

      if (customer && input.saveAddress) {
        const count = await tx.customerAddress.count({ where: { customerId: customer.id } });
        if (count < 10) await tx.customerAddress.create({ data: { ...input.address, customerId: customer.id, isDefault: count === 0 } });
      }
      return created;
    });
    notifyOrderPlaced(order.id, guestToken);
    notifyAdmins({ subject: `New order ${order.orderNumber}`, lines: [`A new order ${order.orderNumber} was placed on the Storefront.`], adminPath: `/orders/${order.id}`, dedupeKey: `admin-new-order:${order.id}`, orderId: order.id });
    return { orderNumber: order.orderNumber, guestToken, duplicate: false };
  } catch (e) {
    // Two identical submissions at the same instant: the second one loses the unique race.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && String(e.meta?.target).includes('idempotencyKey')) {
      const o = await prisma.order.findUniqueOrThrow({ where: { idempotencyKey: input.idempotencyKey }, select: { orderNumber: true } });
      return { orderNumber: o.orderNumber, guestToken: null, duplicate: true };
    }
    throw e;
  }
}
