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
  /** Part of the fee that is the supplier's (CJdropshipping) own freight for items shipped straight to the customer. */
  supplierFee: number | null;
};

/** CJ items' delivery fee, as quoted by the Admin service from CJ's own freight (never invented). */
export type CjFreight = { status: 'QUOTED'; productIds: string[]; feeNgn: number; days: string | null } | { status: 'UNAVAILABLE'; productIds: string[] } | { status: 'NONE' };

const CJ_SUPPLIER_NAME = 'CJdropshipping';

/**
 * Asks the Admin service (which holds the CJ connection) for CJ's freight for these items. Any failure
 * is "UNAVAILABLE" for the given items, so staff confirm the fee; nothing is guessed.
 */
export type ShipRef = { productId: string; variantId?: string | null; quantity: number };

export async function fetchCjFreight(items: ShipRef[], country: string): Promise<CjFreight> {
  const base = (process.env.ADMIN_INTERNAL_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/admin/api/public/cj-freight`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items, country }), cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => null)) as { data?: CjFreight } | null;
    if (res.ok && body?.data && ['QUOTED', 'UNAVAILABLE', 'NONE'].includes(body.data.status)) return body.data;
  } catch {
    // fall through
  }
  return { status: 'UNAVAILABLE', productIds: items.map((i) => i.productId) };
}

/** Weight, size and supplier mapping of each cart line: the chosen variant's own, else the product's. */
async function shipData(items: ShipRef[], db: Db) {
  const variantIds = items.map((i) => i.variantId).filter((v): v is string => !!v);
  const products = await db.product.findMany({
    where: { id: { in: items.map((i) => i.productId) }, status: 'ACTIVE' },
    select: {
      id: true, name: true, priceCurrency: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true, supplierName: true, supplierVariantId: true,
      variants: { where: { id: { in: variantIds } }, select: { id: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true, supplierVariantId: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return items.map((i) => {
    const p = byId.get(i.productId);
    if (!p) return { item: i, p: null };
    const v = i.variantId ? p.variants.find((x) => x.id === i.variantId) ?? null : null;
    const dims = v && v.lengthCm && v.widthCm && v.heightCm ? v : p;
    return {
      item: i, p,
      name: p.name,
      weightKg: n(v?.weightKg ?? null) ?? n(p.weightKg), lengthCm: n(dims.lengthCm), widthCm: n(dims.widthCm), heightCm: n(dims.heightCm),
      cj: p.supplierName === CJ_SUPPLIER_NAME && !!(v ? v.supplierVariantId : p.supplierVariantId),
    };
  });
}

/** Items of a cart that CJdropshipping ships straight to the customer. */
export async function cjItemsOf(items: ShipRef[], db: Db = prisma) {
  return (await shipData(items, db)).filter((d) => d.p && d.cj).map((d) => d.item);
}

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
 * destinations use the zone listing the country, else the "all other countries" zone (the provisional
 * rate); with neither, staff send a quotation ("quotation requested").
 */
export async function shippingForCart(items: ShipRef[], dest: Destination, option: DeliveryOption = 'STANDARD', db: Db = prisma, pre: { cjFreight?: CjFreight } = {}): Promise<CartShipping> {
  const country = dest.country || HOME_COUNTRY;
  const international = country !== HOME_COUNTRY;
  const [zones, lines, settings] = await Promise.all([activeZones(db), shipData(items, db), shippingSettings(db)]);
  if (international && !destinationCountries(settings.international).some((c) => c.code === country)) {
    throw new HttpError(400, 'We do not deliver to this country.', { 'address.country': ['We do not deliver to this country.'] });
  }
  // CJ items (management decision, 10 Dec 2026): charged CJ's own freight to the customer's country;
  // every other item keeps the shop's zone fee. A variant uses its own weight, size and CJ mapping.
  const cjItems = lines.filter((l) => l.p && l.cj).map((l) => l.item);
  const cj: CjFreight = cjItems.length ? pre.cjFreight ?? (await fetchCjFreight(cjItems, country)) : { status: 'NONE' };
  const shipItems: ShipItem[] = [];
  for (const l of lines) {
    if (!l.p || l.cj) continue;
    shipItems.push({ quantity: l.item.quantity, name: l.name!, weightKg: l.weightKg ?? null, lengthCm: l.lengthCm ?? null, widthCm: l.widthCm ?? null, heightCm: l.heightCm ?? null });
  }
  const zone = international ? zoneForCountry(zones, country) : zoneForState(zones, dest.state);
  const expressBase = zone && zone.expressEnabled && zone.expressBaseFee !== null ? n(zone.expressBaseFee) : null;
  const opts = { bands: settings.bands };

  const standard = quoteShipping(shipItems, zone ? rates(zone, n(zone.baseFee)) : null, opts);
  const expressQuote = expressBase !== null && zone ? quoteShipping(shipItems, rates(zone, expressBase), opts) : null;
  const express = { available: expressQuote !== null, fee: expressQuote?.status === 'QUOTED' ? expressQuote.fee : null, estimate: expressQuote ? zone?.expressEstimate ?? null : null };

  const onlyCj = cjItems.length > 0 && shipItems.length === 0;
  // Express is a zone service; carts with CJ items use CJ's method for those items, so express is not offered.
  const useExpress = option === 'EXPRESS' && expressQuote !== null && cjItems.length === 0;
  let quote: ShippingQuote = onlyCj ? { status: 'QUOTED', fee: 0, chargeableKg: 0 } : useExpress ? expressQuote! : standard;
  // International parcels with no verified rate: always a staff quotation (never an invented price).
  if (!onlyCj && international && quote.status === 'TO_BE_CONFIRMED' && (quote.reason === 'NO_ZONE' || quote.reason === 'NO_RATES')) quote = { status: 'TO_BE_CONFIRMED', reason: 'INTERNATIONAL' };
  let supplierFee: number | null = null;
  let estimate = useExpress ? zone?.expressEstimate ?? null : zone?.estimate ?? null;
  if (cj.status === 'QUOTED') {
    supplierFee = cj.feeNgn;
    if (quote.status === 'QUOTED') quote = { ...quote, fee: quote.fee + cj.feeNgn };
    const cjEstimate = cj.days ? `${cj.days} days` : null;
    estimate = onlyCj ? cjEstimate : cjEstimate && estimate ? `${estimate}; some items ${cjEstimate}` : estimate;
  } else if (cj.status === 'UNAVAILABLE') {
    // No CJ quote: staff confirm the fee (never an invented price).
    quote = { status: 'TO_BE_CONFIRMED', reason: international ? 'INTERNATIONAL' : 'NO_RATES' };
    if (onlyCj) estimate = null;
  }
  return {
    ...quote,
    currency: 'NGN',
    option: useExpress ? 'EXPRESS' : 'STANDARD',
    international,
    country,
    countryName: countryName(country),
    zoneName: onlyCj ? 'Direct delivery' : zone?.name ?? null,
    // Zone estimates are shown exactly as staff entered them; CJ items use CJ's own delivery days.
    estimate,
    message: quote.status === 'TO_BE_CONFIRMED' ? SHIPPING_REASON_TEXT[quote.reason] : null,
    express: cjItems.length ? { available: false, fee: null, estimate: null } : express,
    supplierFee,
  };
}

/** Shown at checkout and on order pages for international deliveries. */
export const CUSTOMS_NOTE = 'International parcels may be subject to import duties, taxes and customs fees set by the destination country. These are not included in our prices or delivery fee and are payable by the recipient to the courier or customs authority. Where our team sends a delivery quotation, it tells you the courier, the estimated delivery time and any documents needed.';
