/**
 * Store-wide shipping settings (server only), shared by the Storefront and the Admin Portal.
 * Stored as StoreSetting rows; missing or invalid values fall back to the approved defaults.
 *
 * - shipping.weightBands: chargeable-weight bands and multipliers for WEIGHT_BANDS zones.
 * - shipping.international: whether international delivery can be requested, and to which
 *   countries (an empty list means every country in the list). International orders with no
 *   verified zone rates are placed as "quotation requested"; staff send the quote before payment.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { COUNTRIES, HOME_COUNTRY } from './countries';
import { DEFAULT_WEIGHT_BANDS, validateBands, type WeightBand } from './shipping';

export const WEIGHT_BANDS_KEY = 'shipping.weightBands';
export const INTERNATIONAL_KEY = 'shipping.international';

export type InternationalSetting = { enabled: boolean; countries: string[] };
export const DEFAULT_INTERNATIONAL: InternationalSetting = { enabled: true, countries: [] };

type Db = Pick<PrismaClient, 'storeSetting'> | Prisma.TransactionClient;

export function parseBands(value: unknown): WeightBand[] {
  if (!Array.isArray(value)) return DEFAULT_WEIGHT_BANDS;
  const bands = value.map((b) => ({ upToKg: Number((b as WeightBand)?.upToKg), multiplier: Number((b as WeightBand)?.multiplier) }));
  return validateBands(bands) ? DEFAULT_WEIGHT_BANDS : bands;
}

export function parseInternational(value: unknown): InternationalSetting {
  if (!value || typeof value !== 'object') return DEFAULT_INTERNATIONAL;
  const v = value as Partial<InternationalSetting>;
  const valid = new Set(COUNTRIES.map((c) => c.code));
  return {
    enabled: v.enabled !== false,
    countries: Array.isArray(v.countries) ? v.countries.filter((c): c is string => typeof c === 'string' && valid.has(c) && c !== HOME_COUNTRY) : [],
  };
}

export async function shippingSettings(db: Db) {
  const rows = await db.storeSetting.findMany({ where: { key: { in: [WEIGHT_BANDS_KEY, INTERNATIONAL_KEY] } } });
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return { bands: parseBands(get(WEIGHT_BANDS_KEY)), international: parseInternational(get(INTERNATIONAL_KEY)) };
}

/** Countries a customer can choose at checkout: Nigeria first, then allowed international destinations. */
export function destinationCountries(international: InternationalSetting) {
  const home = COUNTRIES.find((c) => c.code === HOME_COUNTRY)!;
  if (!international.enabled) return [home];
  const allowed = international.countries.length ? new Set(international.countries) : null;
  return [home, ...COUNTRIES.filter((c) => c.code !== HOME_COUNTRY && (!allowed || allowed.has(c.code)))];
}
