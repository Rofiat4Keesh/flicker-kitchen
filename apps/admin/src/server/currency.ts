import { prisma, Prisma } from '@flicker/db';
import { CURRENCY_SETTING_KEY, FOREIGN_CURRENCIES, parseCurrencySetting, type CurrencySetting, type ForeignCurrency } from '@flicker/db/currency';
import { getCurrencySetting, getEffectiveRates, refreshAutomaticRates } from '@flicker/db/rates';
import type { z } from 'zod';
import type { currencySettingInput, exchangeRateInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { ServiceError } from './errors';

export { getCurrencySetting, getEffectiveRates };

export function rateHistory(take = 60) {
  return prisma.exchangeRate.findMany({ where: { quoteCurrency: 'NGN', baseCurrency: { in: [...FOREIGN_CURRENCIES] } }, orderBy: { createdAt: 'desc' }, take });
}

/** The current USD rate row (kept for older callers). */
export async function currentRate() {
  const { detail } = await getEffectiveRates();
  return detail.USD ?? null;
}

/** Records a manual rate (naira per 1 unit). Manual rates take priority for that currency from now on. */
export async function recordRate(input: z.infer<typeof exchangeRateInput>, actor: AuditActor) {
  const currency = input.currency;
  return prisma.$transaction(async (tx) => {
    const rate = await tx.exchangeRate.create({
      data: { baseCurrency: currency, quoteCurrency: 'NGN', rate: new Prisma.Decimal(input.rate), kind: 'MANUAL', source: input.source, observedAt: new Date(`${input.observedAt}T00:00:00Z`), note: input.note ?? null, createdById: actor.id, createdByName: actor.name },
    });
    const row = await tx.storeSetting.findUnique({ where: { key: CURRENCY_SETTING_KEY } });
    const current = parseCurrencySetting(row?.value);
    if (!current.useManual[currency]) {
      const value = { ...current, useManual: { ...current.useManual, [currency]: true } };
      await tx.storeSetting.upsert({ where: { key: CURRENCY_SETTING_KEY }, create: { key: CURRENCY_SETTING_KEY, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    }
    await recordAudit(tx, actor, { action: 'currency.rate', entityType: 'ExchangeRate', entityId: rate.id, summary: `Recorded manual exchange rate 1 ${currency} = ₦${input.rate} (source: ${input.source}, dated ${input.observedAt}). Manual rate now overrides automatic rates for ${currency}.` });
    return rate;
  });
}

/** Saves the display and automatic-update settings. Currencies can only be shown once they have a rate. */
export async function saveCurrencySetting(input: z.infer<typeof currencySettingInput>, actor: AuditActor) {
  const current = await getCurrencySetting();
  const next: CurrencySetting = {
    enabled: input.enabled ?? current.enabled,
    useManual: { ...current.useManual, ...(input.useManual ?? {}) },
    autoEnabled: input.autoEnabled ?? current.autoEnabled,
    autoMaxAgeHours: input.autoMaxAgeHours ?? current.autoMaxAgeHours,
  };
  const { rates } = await getEffectiveRates(next);
  const missing = next.enabled.filter((c) => !rates[c]);
  if (missing.length && !next.autoEnabled) throw new ServiceError(409, `Record a rate for ${missing.join(', ')} (or turn on automatic rates) before showing prices in it.`);
  const changes: string[] = [];
  const shown = (s: CurrencySetting) => (s.enabled.length ? s.enabled.join(', ') : 'none');
  if (shown(current) !== shown(next)) changes.push(`shop currencies: ${shown(next)}`);
  if (current.autoEnabled !== next.autoEnabled) changes.push(`automatic rates ${next.autoEnabled ? 'on' : 'off'}`);
  if (current.autoMaxAgeHours !== next.autoMaxAgeHours) changes.push(`automatic update every ${next.autoMaxAgeHours} h`);
  for (const c of FOREIGN_CURRENCIES) if (current.useManual[c] !== next.useManual[c]) changes.push(`${c} uses ${next.useManual[c] ? 'the manual rate (override)' : 'the automatic rate'}`);
  const value = next as unknown as Prisma.InputJsonValue;
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({ where: { key: CURRENCY_SETTING_KEY }, create: { key: CURRENCY_SETTING_KEY, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'currency.display', entityType: 'ExchangeRate', summary: changes.length ? `Currency settings changed: ${changes.join('; ')}.` : 'Currency settings saved (no change).' });
  });
  return next;
}

/** Fetches automatic rates now (staff action). */
export async function refreshNow(actor: AuditActor) {
  const result = await refreshAutomaticRates({ id: actor.id, name: `${actor.name} (automatic update)` });
  await recordAudit(prisma, actor, {
    action: 'currency.autoRefresh', entityType: 'ExchangeRate',
    summary: result.error ? `Automatic rate update failed: ${result.error}` : `Automatic rate update: ${result.recorded.map((r) => `1 ${r.currency} = ₦${r.rate}`).join(', ') || 'no rate used'}${result.skipped.length ? `; skipped ${result.skipped.join('; ')}` : ''}.`,
  });
  return result;
}

export type { ForeignCurrency };
