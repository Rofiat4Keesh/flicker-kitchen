import { HOME_COUNTRY, countryName } from '@flicker/db/countries';
import { quoteShipping, SHIPPING_REASON_TEXT, zoneForCountry, zoneForState, type ShipItem, type ShippingQuote, type ZoneRates } from '@flicker/db/shipping';
import { destinationCountries, shippingSettings } from '@flicker/db/shipping-settings';
import type { Prisma } from '@flicker/db';
import { HttpError } from './http';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;
const n = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));

export type DeliveryOption = 'STANDARD' | 'EXPRESS';
export type Destination = { country: string; state: string };
export type CartShipping = ShippingQuote & {
  currency: 'NGN';
  option: DeliveryOption;
  international: boolean;
  country: string;
  countryName: string;
  zoneName: string | null;
  estimate: string | null;
  message: string | null;
  /** Express delivery for this destination, only when staff have switched it on and entered a fee. */
  express: { available: boolean; fee: number | null; estimate: string | null };
};

/** Active zones (all are read; there are few). */
export function activeZones(db: Db = prisma) {
  return db.shippingZone.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
}

type Zone = Awaited<ReturnType<typeof activeZones>>[number];
const rates = (z: Zone, base: number | null): ZoneRates => ({ rateMode: z.rateMode, baseFee: base, perKgFee: n(z.perKgFee), includedKg: n(z.includedKg) ?? 0, volumetricDivisor: z.volumetricDivisor });

/** Countries customers can choose at checkout (Nigeria first). */
export async function checkoutCountries(db: Db = prisma) {
  return destinationCountries((await shippingSettings(db)).international);
}

/** Active couriers that handle international parcels, offered as an optional preference. */
export function internationalCouriers(db: Db = prisma) {
  return db.courier.findMany({ where: { isActive: true, scope: { in: ['INTERNATIONAL', 'BOTH'] } }, select: { name: true }, orderBy: { name: 'asc' } });
}

/**
 * Delivery fee and estimate for a cart. Uses product weights and dimensions from the database, the
 * destination zone's staff-entered rates and estimate, and the store's weight bands. International
 * destinations without verified zone rates are quoted by staff ("quotation requested").
 */
export async function shippingForCart(items: { productId: string; quantity: number }[], dest: Destination, option: DeliveryOption = 'STANDARD', db: Db = prisma): Promise<CartShipping> {
  const country = dest.country || HOME_COUNTRY;
  const international = country !== HOME_COUNTRY;
  const [zones, products, settings] = await Promise.all([
    activeZones(db),
    db.product.findMany({ where: { id: { in: items.map((i) => i.productId) }, status: 'ACTIVE' }, select: { id: true, name: true, priceCurrency: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true } }),
    shippingSettings(db),
  ]);
  if (international && !destinationCountries(settings.international).some((c) => c.code === country)) {
    throw new HttpError(400, 'We do not deliver to this country.', { 'address.country': ['We do not deliver to this country.'] });
  }
  const byId = new Map(products.map((p) => [p.id, p]));
  const shipItems: ShipItem[] = [];
  const currencies = new Set<string>();
  for (const i of items) {
    const p = byId.get(i.productId);
    if (!p) continue;
    currencies.add(p.priceCurrency);
    shipItems.push({ quantity: i.quantity, name: p.name, weightKg: n(p.weightKg), lengthCm: n(p.lengthCm), widthCm: n(p.widthCm), heightCm: n(p.heightCm) });
  }
  const currency = currencies.size === 1 ? [...currencies][0] : currencies.size ? 'MIXED' : 'NGN';
  const zone = international ? zoneForCountry(zones, country) : zoneForState(zones, dest.state);
  const expressBase = zone && zone.expressEnabled && zone.expressBaseFee !== null ? n(zone.expressBaseFee) : null;
  const opts = { currency, bands: settings.bands };

  const standard = quoteShipping(shipItems, zone ? rates(zone, n(zone.baseFee)) : null, opts);
  const expressQuote = expressBase !== null && zone ? quoteShipping(shipItems, rates(zone, expressBase), opts) : null;
  const express = { available: expressQuote !== null, fee: expressQuote?.status === 'QUOTED' ? expressQuote.fee : null, estimate: expressQuote ? zone?.expressEstimate ?? null : null };

  const useExpress = option === 'EXPRESS' && expressQuote !== null;
  let quote: ShippingQuote = useExpress ? expressQuote : standard;
  // International parcels with no verified rate: always a staff quotation (never an invented price).
  if (international && quote.status === 'TO_BE_CONFIRMED' && (quote.reason === 'NO_ZONE' || quote.reason === 'NO_RATES')) quote = { status: 'TO_BE_CONFIRMED', reason: 'INTERNATIONAL' };
  return {
    ...quote,
    currency: 'NGN',
    option: useExpress ? 'EXPRESS' : 'STANDARD',
    international,
    country,
    countryName: countryName(country),
    zoneName: zone?.name ?? null,
    // The approved estimate entered for the zone is shown exactly as written; none is generated.
    estimate: useExpress ? zone?.expressEstimate ?? null : zone?.estimate ?? null,
    message: quote.status === 'TO_BE_CONFIRMED' ? SHIPPING_REASON_TEXT[quote.reason] : null,
    express,
  };
}

/** Shown at checkout and on order pages for international deliveries. */
export const CUSTOMS_NOTE = 'International parcels may be subject to import duties, taxes and customs fees set by the destination country. These are not included in our prices or delivery quotation and are payable by the recipient to the courier or customs authority. Our quotation tells you the courier, the estimated delivery time and any documents needed.';
