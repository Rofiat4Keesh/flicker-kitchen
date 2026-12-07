/**
 * Currency helpers shared by both apps. Pure TypeScript (safe in the browser).
 * Rates are always supplied by staff (ExchangeRate table); nothing here contains a rate.
 */
export type CurrencyCode = 'NGN' | 'USD';
export const CURRENCY_SETTING_KEY = 'currency';
export type CurrencySetting = { usdDisplayEnabled: boolean };
export const CURRENCY_COOKIE = 'fk_currency';

/** Converts using `ngnPerUsd` (NGN per 1 USD). Returns null when no rate is available. */
export function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode, ngnPerUsd: number | null): number | null {
  if (from === to) return amount;
  if (!ngnPerUsd || !(ngnPerUsd > 0)) return null;
  const v = from === 'USD' ? amount * ngnPerUsd : amount / ngnPerUsd;
  return Math.round(v * 100) / 100;
}

export function formatCurrency(amount: number, currency: CurrencyCode, opts: { decimals?: boolean } = {}) {
  const decimals = opts.decimals ?? currency === 'USD';
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
    style: 'currency', currency, minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0,
  }).format(amount);
}
