import { quoteShipping, SHIPPING_REASON_TEXT, zoneForState, type ShipItem, type ShippingQuote } from '@flicker/db/shipping';
import type { Prisma } from '@flicker/db';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;
const n = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));

export type CartShipping = ShippingQuote & { currency: 'NGN'; zoneName: string | null; estimate: string | null; message: string | null };

/** Active zones (all are read; there are few). */
export function activeZones(db: Db = prisma) {
  return db.shippingZone.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
}

/**
 * Delivery fee and estimate for a cart going to a Nigerian state. Uses product weights and
 * dimensions from the database and the zone's staff-entered rates and estimate.
 */
export async function shippingForCart(items: { productId: string; quantity: number }[], state: string, db: Db = prisma): Promise<CartShipping> {
  const [zones, products] = await Promise.all([
    activeZones(db),
    db.product.findMany({ where: { id: { in: items.map((i) => i.productId) }, status: 'ACTIVE' }, select: { id: true, name: true, priceCurrency: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true } }),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const shipItems: ShipItem[] = [];
  const currencies = new Set<string>();
  for (const i of items) {
    const p = byId.get(i.productId);
    if (!p) continue;
    currencies.add(p.priceCurrency);
    shipItems.push({ quantity: i.quantity, name: p.name, weightKg: n(p.weightKg), lengthCm: n(p.lengthCm), widthCm: n(p.widthCm), heightCm: n(p.heightCm) });
  }
  const zone = zoneForState(zones, state);
  const quote = quoteShipping(shipItems, zone ? { baseFee: n(zone.baseFee), perKgFee: n(zone.perKgFee), includedKg: n(zone.includedKg) ?? 0, volumetricDivisor: zone.volumetricDivisor } : null, { currency: currencies.size === 1 ? [...currencies][0] : currencies.size ? 'MIXED' : 'NGN' });
  return {
    ...quote,
    currency: 'NGN',
    zoneName: zone?.name ?? null,
    // The approved estimate entered for the zone is shown exactly as written; none is generated.
    estimate: zone?.estimate ?? null,
    message: quote.status === 'TO_BE_CONFIRMED' ? SHIPPING_REASON_TEXT[quote.reason] : null,
  };
}
