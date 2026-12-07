import { FOREIGN_CURRENCIES, type ForeignCurrency, type RateMap } from '@flicker/db/currency';
import { autoSourceLabel, getCurrencySetting, getEffectiveRates, refreshIfStale } from '@flicker/db/rates';

export type CurrencyConfig = { currencies: ForeignCurrency[]; rates: RateMap; autoSource: string };

/**
 * Currencies the shop may show (switched on by staff AND with a rate in force) and their rates.
 * Manual rates take priority over automatic ones unless staff chose automatic. No rate is assumed.
 */
export async function currencyConfig(): Promise<CurrencyConfig & { usdEnabled: boolean; rate: { ngnPerUsd: number; source: string; observedAt: string } | null }> {
  const setting = await getCurrencySetting();
  void refreshIfStale(setting);
  const { rates } = await getEffectiveRates(setting);
  const currencies = FOREIGN_CURRENCIES.filter((c) => setting.enabled.includes(c) && rates[c]);
  const usd = rates.USD;
  return {
    currencies,
    rates,
    autoSource: autoSourceLabel(),
    usdEnabled: currencies.includes('USD'),
    rate: usd ? { ngnPerUsd: usd.ngnPer, source: usd.source, observedAt: usd.observedAt } : null,
  };
}
