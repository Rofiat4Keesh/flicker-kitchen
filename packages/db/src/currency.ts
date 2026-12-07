/**
 * Currency helpers shared by both apps. Pure TypeScript (safe in the browser).
 *
 * Orders are always charged in the product's own currency (normally naira). Other currencies are
 * display-only approximations. Every rate is stored as "naira per 1 unit of the foreign currency".
 * Rates come from staff (MANUAL) or from the configured provider (AUTOMATIC); nothing here
 * contains a rate.
 */
export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'EUR';
export const CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR'] as const satisfies readonly CurrencyCode[];
export const FOREIGN_CURRENCIES = ['USD', 'GBP', 'EUR'] as const;
export type ForeignCurrency = (typeof FOREIGN_CURRENCIES)[number];

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; name: string; locale: string; decimals: boolean }> = {
  NGN: { symbol: '₦', name: 'Nigerian naira', locale: 'en-NG', decimals: false },
  USD: { symbol: '$', name: 'US dollar', locale: 'en-US', decimals: true },
  GBP: { symbol: '£', name: 'British pound', locale: 'en-GB', decimals: true },
  EUR: { symbol: '€', name: 'Euro', locale: 'en-IE', decimals: true },
};

export const CURRENCY_SETTING_KEY = 'currency';
export const CURRENCY_COOKIE = 'fk_currency';

export type RateKind = 'MANUAL' | 'AUTOMATIC';
/** The rate in force for one currency: naira per 1 unit. */
export type RateInfo = { ngnPer: number; kind: RateKind; source: string; observedAt: string };
export type RateMap = Partial<Record<ForeignCurrency, RateInfo>>;

export type CurrencySetting = {
  /** Foreign currencies the shop may show prices in (only those with a rate are actually offered). */
  enabled: ForeignCurrency[];
  /** Per currency: true = the latest manual rate overrides automatic rates (the default). */
  useManual: Record<ForeignCurrency, boolean>;
  /** Automatic rate updates from the configured provider (switched on by staff). */
  autoEnabled: boolean;
  /** How old the latest automatic rate may be before a new one is fetched. */
  autoMaxAgeHours: number;
};

export function isForeignCurrency(v: unknown): v is ForeignCurrency {
  return typeof v === 'string' && (FOREIGN_CURRENCIES as readonly string[]).includes(v);
}

export function isCurrency(v: unknown): v is CurrencyCode {
  return typeof v === 'string' && (CURRENCIES as readonly string[]).includes(v);
}

/** Reads the stored setting, including the older `{ usdDisplayEnabled }` shape. */
export function parseCurrencySetting(value: unknown): CurrencySetting {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const enabled = Array.isArray(v.enabled) ? (v.enabled.filter(isForeignCurrency) as ForeignCurrency[]) : v.usdDisplayEnabled === true ? (['USD'] as ForeignCurrency[]) : [];
  const um = (v.useManual && typeof v.useManual === 'object' ? v.useManual : {}) as Record<string, unknown>;
  const hours = Number(v.autoMaxAgeHours);
  return {
    enabled: [...new Set(enabled)],
    useManual: { USD: um.USD !== false, GBP: um.GBP !== false, EUR: um.EUR !== false },
    autoEnabled: v.autoEnabled === true,
    autoMaxAgeHours: Number.isFinite(hours) && hours >= 1 && hours <= 168 ? Math.round(hours) : 12,
  };
}

/** Naira per unit for each currency, from a RateMap. */
export function ngnPerMap(rates: RateMap | null | undefined): Partial<Record<ForeignCurrency, number>> {
  const out: Partial<Record<ForeignCurrency, number>> = {};
  for (const c of FOREIGN_CURRENCIES) if (rates?.[c]?.ngnPer) out[c] = rates[c]!.ngnPer;
  return out;
}

/** Converts via naira. Returns null when a needed rate is missing. */
export function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode, ngnPer: Partial<Record<ForeignCurrency, number>>): number | null {
  if (from === to) return amount;
  const toNgn = from === 'NGN' ? 1 : ngnPer[from];
  const fromNgn = to === 'NGN' ? 1 : ngnPer[to];
  if (!toNgn || !(toNgn > 0) || !fromNgn || !(fromNgn > 0)) return null;
  return Math.round(((amount * toNgn) / fromNgn) * 100) / 100;
}

export function formatCurrency(amount: number, currency: CurrencyCode, opts: { decimals?: boolean } = {}) {
  const meta = CURRENCY_META[currency];
  const decimals = opts.decimals ?? meta.decimals;
  return new Intl.NumberFormat(meta.locale, {
    style: 'currency', currency, minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0,
  }).format(amount);
}
