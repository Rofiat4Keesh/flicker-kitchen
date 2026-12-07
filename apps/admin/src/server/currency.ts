import { prisma, Prisma } from '@flicker/db';
import { CURRENCY_SETTING_KEY, type CurrencySetting } from '@flicker/db/currency';
import type { z } from 'zod';
import type { exchangeRateInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { ServiceError } from './errors';

const PAIR = { baseCurrency: 'USD', quoteCurrency: 'NGN' } as const;

export function currentRate() {
  return prisma.exchangeRate.findFirst({ where: PAIR, orderBy: { createdAt: 'desc' } });
}

export function rateHistory(take = 50) {
  return prisma.exchangeRate.findMany({ where: PAIR, orderBy: { createdAt: 'desc' }, take });
}

export async function getCurrencySetting(): Promise<CurrencySetting & { updatedByName?: string; updatedAt?: Date }> {
  const row = await prisma.storeSetting.findUnique({ where: { key: CURRENCY_SETTING_KEY } });
  const value = (row?.value ?? {}) as Partial<CurrencySetting>;
  return { usdDisplayEnabled: value.usdDisplayEnabled === true, updatedByName: row?.updatedByName, updatedAt: row?.updatedAt };
}

/** Records a new NGN-per-USD rate. Earlier rates are kept; existing orders are never changed. */
export async function recordRate(input: z.infer<typeof exchangeRateInput>, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const rate = await tx.exchangeRate.create({
      data: { ...PAIR, rate: new Prisma.Decimal(input.rate), source: input.source, observedAt: new Date(`${input.observedAt}T00:00:00Z`), note: input.note ?? null, createdById: actor.id, createdByName: actor.name },
    });
    await recordAudit(tx, actor, { action: 'currency.rate', entityType: 'ExchangeRate', entityId: rate.id, summary: `Recorded exchange rate 1 USD = ₦${input.rate} (source: ${input.source}, dated ${input.observedAt}).` });
    return rate;
  });
}

export async function setUsdDisplay(enabled: boolean, actor: AuditActor) {
  if (enabled && !(await currentRate())) throw new ServiceError(409, 'Record an exchange rate before showing prices in US dollars.');
  const value: CurrencySetting = { usdDisplayEnabled: enabled };
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({ where: { key: CURRENCY_SETTING_KEY }, create: { key: CURRENCY_SETTING_KEY, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'currency.display', entityType: 'ExchangeRate', summary: enabled ? 'Turned on US dollar price display in the shop.' : 'Turned off US dollar price display in the shop.' });
  });
  return value;
}
