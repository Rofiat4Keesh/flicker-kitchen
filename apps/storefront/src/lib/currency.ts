import { prisma } from '@flicker/db';
import { CURRENCY_SETTING_KEY, type CurrencySetting } from '@flicker/db/currency';

export type CurrencyConfig = { usdEnabled: boolean; rate: { ngnPerUsd: number; source: string; observedAt: string } | null };

/** Current staff-entered USD rate and whether USD display is switched on. No rate is ever assumed. */
export async function currencyConfig(): Promise<CurrencyConfig & { rateRow: { rate: unknown; source: string; observedAt: Date } | null }> {
  const [row, setting] = await Promise.all([
    prisma.exchangeRate.findFirst({ where: { baseCurrency: 'USD', quoteCurrency: 'NGN' }, orderBy: { createdAt: 'desc' }, select: { rate: true, source: true, observedAt: true } }),
    prisma.storeSetting.findUnique({ where: { key: CURRENCY_SETTING_KEY } }),
  ]);
  const enabled = ((setting?.value ?? {}) as Partial<CurrencySetting>).usdDisplayEnabled === true;
  const rate = row ? { ngnPerUsd: Number(row.rate), source: row.source, observedAt: row.observedAt.toISOString() } : null;
  return { usdEnabled: enabled && Boolean(rate), rate, rateRow: row };
}
