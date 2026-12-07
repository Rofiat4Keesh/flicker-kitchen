/**
 * Hybrid shipping calculation (pure TypeScript, shared by both apps).
 *
 * Destination zone + product weight/dimensions:
 *   item chargeable weight = max(actual weight, L x W x H / volumetric divisor), times quantity
 *   fee = base fee + per-kg fee x max(0, total chargeable weight - weight included in the base fee)
 * Fees and delivery estimates are entered by staff per zone. When anything needed is missing
 * (no zone for the state, no fees on the zone, a product without a weight, or a non-naira order)
 * the result is "to be confirmed" and staff confirm the fee with the customer, as before.
 * Nothing here contains a price or a delivery time.
 */
/** The 36 states and the Federal Capital Territory, exactly as used in delivery addresses. */
export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu',
  'Federal Capital Territory', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun',
  'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const;

/**
 * Nigeria's six geopolitical zones, offered in the Admin Portal as a starting structure for
 * delivery zones. Only the grouping of states is given: no fees or delivery estimates.
 */
export const GEOPOLITICAL_ZONES: { name: string; states: (typeof NIGERIAN_STATES)[number][] }[] = [
  { name: 'North Central', states: ['Benue', 'Federal Capital Territory', 'Kogi', 'Kwara', 'Nasarawa', 'Niger', 'Plateau'] },
  { name: 'North East', states: ['Adamawa', 'Bauchi', 'Borno', 'Gombe', 'Taraba', 'Yobe'] },
  { name: 'North West', states: ['Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Sokoto', 'Zamfara'] },
  { name: 'South East', states: ['Abia', 'Anambra', 'Ebonyi', 'Enugu', 'Imo'] },
  { name: 'South South', states: ['Akwa Ibom', 'Bayelsa', 'Cross River', 'Delta', 'Edo', 'Rivers'] },
  { name: 'South West', states: ['Ekiti', 'Lagos', 'Ogun', 'Ondo', 'Osun', 'Oyo'] },
];

export type ShipItem = { quantity: number; weightKg: number | null; lengthCm: number | null; widthCm: number | null; heightCm: number | null; name?: string };
export type ZoneRates = { baseFee: number | null; perKgFee: number | null; includedKg: number; volumetricDivisor: number };
export type ShippingReason = 'NO_ZONE' | 'NO_RATES' | 'MISSING_WEIGHT' | 'CURRENCY';
export type ShippingQuote =
  | { status: 'QUOTED'; fee: number; chargeableKg: number }
  | { status: 'TO_BE_CONFIRMED'; reason: ShippingReason; missing?: string[] };

export const SHIPPING_REASON_TEXT: Record<ShippingReason, string> = {
  NO_ZONE: 'We do not have a delivery rate for this state yet. Our team will confirm the delivery fee before you pay.',
  NO_RATES: 'Our team will confirm the delivery fee for this area before you pay.',
  MISSING_WEIGHT: 'Our team will confirm the delivery fee for these items before you pay.',
  CURRENCY: 'Our team will confirm the delivery fee before you pay.',
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Chargeable weight of one unit, or null when the product has no weight. */
export function unitChargeableKg(item: Pick<ShipItem, 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm'>, divisor: number): number | null {
  if (item.weightKg === null || !(item.weightKg > 0)) return null;
  const { lengthCm: l, widthCm: w, heightCm: h } = item;
  const volumetric = l && w && h && l > 0 && w > 0 && h > 0 && divisor > 0 ? (l * w * h) / divisor : 0;
  return round3(Math.max(item.weightKg, volumetric));
}

export function quoteShipping(items: ShipItem[], zone: ZoneRates | null, opts: { currency?: string } = {}): ShippingQuote {
  if (opts.currency && opts.currency !== 'NGN') return { status: 'TO_BE_CONFIRMED', reason: 'CURRENCY' };
  if (!zone) return { status: 'TO_BE_CONFIRMED', reason: 'NO_ZONE' };
  if (zone.baseFee === null && zone.perKgFee === null) return { status: 'TO_BE_CONFIRMED', reason: 'NO_RATES' };
  let total = 0;
  const missing: string[] = [];
  for (const it of items) {
    const unit = unitChargeableKg(it, zone.volumetricDivisor);
    if (unit === null) missing.push(it.name ?? 'item');
    else total += unit * it.quantity;
  }
  if (missing.length) return { status: 'TO_BE_CONFIRMED', reason: 'MISSING_WEIGHT', missing };
  const chargeableKg = round3(total);
  const extraKg = Math.max(0, chargeableKg - (zone.includedKg || 0));
  // Whole naira, rounded up so the quote is never below the zone's rate.
  const fee = Math.ceil((zone.baseFee ?? 0) + (zone.perKgFee ?? 0) * extraKg);
  return { status: 'QUOTED', fee, chargeableKg };
}

/** Picks the active zone covering a state (lowest sort order first). */
export function zoneForState<T extends { states: string[]; isActive: boolean; sortOrder: number }>(zones: T[], state: string): T | null {
  return zones.filter((z) => z.isActive && z.states.includes(state)).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
}
