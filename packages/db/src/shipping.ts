/**
 * Hybrid shipping calculation (pure TypeScript, shared by both apps).
 *
 * Destination zone + product weight/dimensions:
 *   item chargeable weight = max(actual weight, L x W x H / volumetric divisor), times quantity
 *   WEIGHT_BANDS zones: fee = zone base fee x multiplier of the chargeable-weight band
 *                       (above the last band the fee is quoted by staff)
 *   PER_KG zones:       fee = base fee + per-kg fee x max(0, chargeable weight - weight included)
 * Fees, bands and delivery estimates are entered by staff (the approved Nigerian configuration
 * below is management's decision of December 2026; the provisional international rate is described
 * at PROVISIONAL_INTERNATIONAL). When anything needed is missing (no zone,
 * no fees, a product without a weight, a non-naira order, or a parcel above the last band) the
 * result is "to be confirmed" and staff send the customer a quotation before payment.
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
export type WeightBand = { upToKg: number; multiplier: number };
export type RateMode = 'PER_KG' | 'WEIGHT_BANDS';
export type ZoneRates = { rateMode?: RateMode; baseFee: number | null; perKgFee: number | null; includedKg: number; volumetricDivisor: number };
export type ShippingReason = 'NO_ZONE' | 'NO_RATES' | 'MISSING_WEIGHT' | 'CURRENCY' | 'OVERSIZE' | 'INTERNATIONAL';
// CURRENCY is kept only so older order records still have a readable reason; it is no longer produced.
export type ShippingQuote =
  | { status: 'QUOTED'; fee: number; chargeableKg: number; multiplier?: number }
  | { status: 'TO_BE_CONFIRMED'; reason: ShippingReason; missing?: string[]; chargeableKg?: number };

export const SHIPPING_REASON_TEXT: Record<ShippingReason, string> = {
  NO_ZONE: 'We do not have a delivery rate for this area yet. Our team will send you a delivery quotation before you pay.',
  NO_RATES: 'Our team will send you a delivery quotation for this area before you pay.',
  MISSING_WEIGHT: 'Our team will confirm the delivery fee for these items before you pay.',
  CURRENCY: 'Our team will confirm the delivery fee before you pay.',
  OVERSIZE: 'Your order is above 20 kg chargeable weight, so delivery is quoted individually. Our team will send you a quotation before you pay.',
  INTERNATIONAL: 'International delivery is quoted individually. Our team will send you a shipping quotation, including the courier and estimated delivery time, before you pay.',
};

/** Approved weight bands (management decision): above 20 kg the delivery fee is quoted manually. */
export const DEFAULT_WEIGHT_BANDS: WeightBand[] = [
  { upToKg: 2, multiplier: 1 },
  { upToKg: 5, multiplier: 1.5 },
  { upToKg: 10, multiplier: 2 },
  { upToKg: 20, multiplier: 3 },
];

/** Approved Nigerian delivery zones, standard base fees (₦) and delivery estimates (management decision). */
export const APPROVED_NIGERIA_ZONES: { name: string; states: (typeof NIGERIAN_STATES)[number][]; baseFee: number; estimate: string }[] = [
  { name: 'Lagos', states: ['Lagos'], baseFee: 4000, estimate: '1–3 business days' },
  { name: 'Ogun', states: ['Ogun'], baseFee: 5000, estimate: '2–4 business days' },
  { name: 'Southwest', states: ['Ekiti', 'Ondo', 'Osun', 'Oyo'], baseFee: 7500, estimate: '2–5 business days' },
  { name: 'Abuja/FCT', states: ['Federal Capital Territory'], baseFee: 10000, estimate: '3–6 business days' },
  { name: 'South-South & Southeast', states: ['Abia', 'Akwa Ibom', 'Anambra', 'Bayelsa', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Enugu', 'Imo', 'Rivers'], baseFee: 12500, estimate: '4–7 business days' },
  { name: 'North Central', states: ['Benue', 'Kogi', 'Kwara', 'Nasarawa', 'Niger', 'Plateau'], baseFee: 12500, estimate: '4–7 business days' },
  { name: 'Northwest & Northeast', states: ['Adamawa', 'Bauchi', 'Borno', 'Gombe', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'], baseFee: 15000, estimate: '5–10 business days' },
];

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Bands must be sorted, positive and strictly increasing. Returns an error message or null. */
export function validateBands(bands: WeightBand[]): string | null {
  if (!bands.length) return 'Add at least one weight band.';
  let prev = 0;
  for (const b of bands) {
    if (!(b.upToKg > prev)) return 'Each band must end above the previous one.';
    if (!(b.multiplier > 0)) return 'Each multiplier must be above zero.';
    prev = b.upToKg;
  }
  return null;
}

/** Multiplier for a chargeable weight, or null above the last band (manual quotation). Band upper limits are inclusive. */
export function bandMultiplier(kg: number, bands: WeightBand[]): number | null {
  for (const b of bands) if (kg <= b.upToKg) return b.multiplier;
  return null;
}

/** Chargeable weight of one unit, or null when the product has no weight. */
export function unitChargeableKg(item: Pick<ShipItem, 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm'>, divisor: number): number | null {
  if (item.weightKg === null || !(item.weightKg > 0)) return null;
  const { lengthCm: l, widthCm: w, heightCm: h } = item;
  const volumetric = l && w && h && l > 0 && w > 0 && h > 0 && divisor > 0 ? (l * w * h) / divisor : 0;
  return round3(Math.max(item.weightKg, volumetric));
}

/**
 * Delivery fee in naira. Zone fees are always set in NGN and depend only on the destination and the
 * chargeable weight, so the currency a product is priced or displayed in never changes the fee.
 */
export function quoteShipping(items: ShipItem[], zone: ZoneRates | null, opts: { bands?: WeightBand[] } = {}): ShippingQuote {
  if (!zone) return { status: 'TO_BE_CONFIRMED', reason: 'NO_ZONE' };
  const bandsMode = zone.rateMode === 'WEIGHT_BANDS';
  if (bandsMode ? zone.baseFee === null : zone.baseFee === null && zone.perKgFee === null) return { status: 'TO_BE_CONFIRMED', reason: 'NO_RATES' };
  let total = 0;
  const missing: string[] = [];
  for (const it of items) {
    const unit = unitChargeableKg(it, zone.volumetricDivisor);
    if (unit === null) missing.push(it.name ?? 'item');
    else total += unit * it.quantity;
  }
  if (missing.length) return { status: 'TO_BE_CONFIRMED', reason: 'MISSING_WEIGHT', missing };
  const chargeableKg = round3(total);
  if (bandsMode) {
    const multiplier = bandMultiplier(chargeableKg, opts.bands ?? DEFAULT_WEIGHT_BANDS);
    if (multiplier === null) return { status: 'TO_BE_CONFIRMED', reason: 'OVERSIZE', chargeableKg };
    return { status: 'QUOTED', fee: Math.ceil((zone.baseFee ?? 0) * multiplier), chargeableKg, multiplier };
  }
  const extraKg = Math.max(0, chargeableKg - (zone.includedKg || 0));
  // Whole naira, rounded up so the quote is never below the zone's rate.
  const fee = Math.ceil((zone.baseFee ?? 0) + (zone.perKgFee ?? 0) * extraKg);
  return { status: 'QUOTED', fee, chargeableKg };
}

/** Picks the active zone covering a state (lowest sort order first). */
export function zoneForState<T extends { states: string[]; isActive: boolean; sortOrder: number; kind?: string; baseFee?: unknown }>(zones: T[], state: string): T | null {
  const wanted = canonicalState(state);
  if (!wanted) return null;
  const covering = zones
    .filter((z) => z.isActive && (z.kind ?? 'DOMESTIC') === 'DOMESTIC' && z.states.some((s) => canonicalState(s) === wanted))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Prefer a zone that actually has a rate, so a rate-less zone can never hide a configured one.
  return covering.find((z) => z.baseFee !== null && z.baseFee !== undefined) ?? covering[0] ?? null;
}

const STATE_ALIASES: Record<string, (typeof NIGERIAN_STATES)[number]> = {
  fct: 'Federal Capital Territory', abuja: 'Federal Capital Territory', abujafct: 'Federal Capital Territory', fctabuja: 'Federal Capital Territory',
  federalcapitalterritoryabuja: 'Federal Capital Territory', nassarawa: 'Nasarawa', lagosstate: 'Lagos',
};
const STATE_KEYS = new Map(NIGERIAN_STATES.map((s) => [s.toLowerCase().replace(/[^a-z]/g, ''), s]));

/**
 * The official spelling of a Nigerian state from common variants ("FCT", "Abuja", "akwa-ibom",
 * "Cross River State", extra spaces or different capitals). Returns null when it is not a state.
 */
export function canonicalState(input: string | null | undefined): (typeof NIGERIAN_STATES)[number] | null {
  if (!input) return null;
  let key = input.toLowerCase().replace(/[^a-z]/g, '');
  if (key.endsWith('state') && key !== 'state') key = key.slice(0, -5);
  return STATE_KEYS.get(key) ?? STATE_ALIASES[key] ?? null;
}

/**
 * Picks the active international zone for a country: a zone that lists the country wins; otherwise
 * an "all other countries" zone (an international zone with an empty country list) applies.
 */
export function zoneForCountry<T extends { countries: string[]; isActive: boolean; sortOrder: number; kind: string }>(zones: T[], country: string): T | null {
  const intl = zones.filter((z) => z.isActive && z.kind === 'INTERNATIONAL').sort((a, b) => a.sortOrder - b.sortOrder);
  return intl.find((z) => z.countries.includes(country)) ?? intl.find((z) => z.countries.length === 0) ?? null;
}

/** An international zone with no listed countries covers every country not listed in another zone. */
export const isAllOtherCountries = (z: { kind: string; countries: string[] }) => z.kind === 'INTERNATIONAL' && z.countries.length === 0;

/**
 * Provisional international rate (management instruction, December 2026: "publish realistic
 * provisional international shipping rates using Jumia, Jiji and Temu as references").
 * No courier contract or export rate card exists yet, so this is NOT a verified courier rate.
 * How each figure was derived (references checked 8 December 2026):
 * - Per-kg charge: Jumia Global's published cross-border rate for Nigeria, US$15 per kg of chargeable
 *   weight (greater of actual and volumetric weight), jumia-global.com/pricecommission.
 * - First 2 kg: 2 kg x US$15, matching the 2 kg first band used for Nigerian deliveries.
 * - Estimate: Jumia Global quotes 10-20 days to Nigeria and Temu 8-14 business days; the longer
 *   window is used, in business days.
 * - Naira: CBN official rate about NGN 1,390 per US$ on 8 December 2026, rounded up to NGN 1,400.
 * - Jiji: publishes no international shipping (seller-arranged delivery within Nigeria only), so it
 *   gives no price input. Temu's free/US$12.90 express offers are subsidised, so express is not offered.
 * Staff can change or replace it in Admin -> Shipping; a zone listing a country takes priority.
 */
export const PROVISIONAL_INTERNATIONAL = {
  name: 'International (provisional)',
  description: 'Provisional rate pending a courier contract: US$15/kg (Jumia Global cross-border rate) at NGN 1,400/US$; first 2 kg NGN 42,000, then NGN 21,000 per kg. Estimate from Jumia Global (10–20 days) and Temu (8–14 business days). Jiji publishes no international shipping. Not a verified courier rate.',
  baseFee: 42000,
  perKgFee: 21000,
  includedKg: 2,
  estimate: '10–20 business days (provisional rate)',
} as const;
