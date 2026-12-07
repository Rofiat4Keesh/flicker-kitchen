/**
 * Exchange rates (server only). Shared by the Storefront and the Admin Portal.
 *
 * - MANUAL rates are entered by staff. By default the latest manual rate for a currency takes
 *   priority over automatic rates; staff can switch a currency back to automatic.
 * - AUTOMATIC rates are fetched from the provider configured in FX_AUTO_SOURCE_URL (default: the
 *   free ExchangeRate-API "open access" endpoint), only after staff switch automatic updates on.
 *   The provider address comes from the environment only, never from user input.
 * - Every rate is a new row; nothing is overwritten, and existing orders keep their snapshot.
 * - Safety: an automatic rate that moves more than MAX_AUTO_JUMP from the previous automatic
 *   rate is not used; staff are shown the error and can enter a manual rate.
 */
import { Prisma } from '@prisma/client';
import { prisma } from './index';
import {
  CURRENCY_SETTING_KEY, FOREIGN_CURRENCIES, parseCurrencySetting,
  type CurrencySetting, type ForeignCurrency, type RateInfo, type RateKind, type RateMap,
} from './currency';

export const AUTO_STATUS_KEY = 'currency.auto';
export const MAX_AUTO_JUMP = 0.25;
export const DEFAULT_AUTO_SOURCE_URL = 'https://open.er-api.com/v6/latest/NGN';
const FETCH_TIMEOUT_MS = 8000;
const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;

export type AutoStatus = { lastAttemptAt?: string; lastSuccessAt?: string; lastError?: string | null; skipped?: string[] };

export function autoSourceUrl() {
  return process.env.FX_AUTO_SOURCE_URL?.trim() || DEFAULT_AUTO_SOURCE_URL;
}

/** A short, human-readable name for the provider (shown to staff and customers). */
export function autoSourceLabel(url = autoSourceUrl()) {
  try {
    const host = new URL(url).hostname;
    return host === 'open.er-api.com' ? 'ExchangeRate-API (open.er-api.com)' : host;
  } catch {
    return 'automatic provider';
  }
}

export async function getCurrencySetting(): Promise<CurrencySetting & { updatedByName?: string; updatedAt?: Date }> {
  const row = await prisma.storeSetting.findUnique({ where: { key: CURRENCY_SETTING_KEY } });
  return { ...parseCurrencySetting(row?.value), updatedByName: row?.updatedByName, updatedAt: row?.updatedAt };
}

export async function getAutoStatus(): Promise<AutoStatus> {
  const row = await prisma.storeSetting.findUnique({ where: { key: AUTO_STATUS_KEY } });
  return (row?.value ?? {}) as AutoStatus;
}

async function saveAutoStatus(status: AutoStatus) {
  const value = status as Prisma.InputJsonValue;
  await prisma.storeSetting.upsert({ where: { key: AUTO_STATUS_KEY }, create: { key: AUTO_STATUS_KEY, value, updatedByName: 'Automatic rate update' }, update: { value, updatedByName: 'Automatic rate update' } });
}

type RateRow = { id: string; rate: Prisma.Decimal; kind: string; source: string; observedAt: Date; createdAt: Date; createdByName: string; note: string | null };
const rateSelect = { id: true, rate: true, kind: true, source: true, observedAt: true, createdAt: true, createdByName: true, note: true } as const;

function latest(currency: ForeignCurrency, kind: RateKind) {
  return prisma.exchangeRate.findFirst({ where: { baseCurrency: currency, quoteCurrency: 'NGN', kind }, orderBy: { createdAt: 'desc' }, select: rateSelect }) as Promise<RateRow | null>;
}

export type EffectiveRate = RateInfo & { id: string; manual: RateRow | null; automatic: RateRow | null };

function toInfo(r: RateRow): RateInfo {
  return { ngnPer: Number(r.rate), kind: r.kind === 'AUTOMATIC' ? 'AUTOMATIC' : 'MANUAL', source: r.source, observedAt: r.observedAt.toISOString() };
}

/**
 * The rate in force for each currency: the latest manual rate when manual priority is on (the
 * default), otherwise the latest automatic rate; either one when only one exists.
 */
export async function getEffectiveRates(setting?: CurrencySetting): Promise<{ rates: RateMap; detail: Partial<Record<ForeignCurrency, EffectiveRate>> }> {
  const s = setting ?? (await getCurrencySetting());
  const rates: RateMap = {};
  const detail: Partial<Record<ForeignCurrency, EffectiveRate>> = {};
  await Promise.all(
    FOREIGN_CURRENCIES.map(async (c) => {
      const [manual, automatic] = await Promise.all([latest(c, 'MANUAL'), latest(c, 'AUTOMATIC')]);
      const chosen = s.useManual[c] ? manual ?? automatic : automatic ?? manual;
      if (!chosen) return;
      rates[c] = toInfo(chosen);
      detail[c] = { ...toInfo(chosen), id: chosen.id, manual, automatic };
    }),
  );
  return { rates, detail };
}

/** Parses the provider response (ExchangeRate-API format, base NGN) into naira per unit. */
export function parseProviderResponse(body: unknown): { ngnPer: Partial<Record<ForeignCurrency, number>>; observedAt: Date } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (b.result !== undefined && b.result !== 'success') throw new Error(`Provider returned an error (${String(b['error-type'] ?? b.result)}).`);
  const base = String(b.base_code ?? b.base ?? '');
  if (base !== 'NGN') throw new Error('Provider response is not based on NGN.');
  const rates = (b.rates && typeof b.rates === 'object' ? b.rates : {}) as Record<string, unknown>;
  const ngnPer: Partial<Record<ForeignCurrency, number>> = {};
  for (const c of FOREIGN_CURRENCIES) {
    const perNgn = Number(rates[c]);
    if (Number.isFinite(perNgn) && perNgn > 0) {
      const v = Math.round((1 / perNgn) * 1e6) / 1e6;
      if (v > 0 && v < 1e7) ngnPer[c] = v;
    }
  }
  if (Object.keys(ngnPer).length === 0) throw new Error('Provider response has no usable USD, GBP or EUR rates.');
  const unix = Number(b.time_last_update_unix);
  const observedAt = Number.isFinite(unix) && unix > 0 ? new Date(unix * 1000) : new Date();
  return { ngnPer, observedAt: observedAt.getTime() > Date.now() ? new Date() : observedAt };
}

export type RefreshResult = { recorded: { currency: ForeignCurrency; rate: number; id: string }[]; skipped: string[]; error: string | null };

/** Fetches automatic rates now and records them (one new row per currency). Never throws. */
export async function refreshAutomaticRates(actor: { id?: string | null; name: string } = { name: 'Automatic rate update' }, fetchImpl: typeof fetch = fetch): Promise<RefreshResult> {
  const url = autoSourceUrl();
  const source = autoSourceLabel(url);
  const attemptAt = new Date().toISOString();
  const previous = await getAutoStatus();
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`Provider answered HTTP ${res.status}.`);
    const { ngnPer, observedAt } = parseProviderResponse(await res.json());
    const recorded: RefreshResult['recorded'] = [];
    const skipped: string[] = [];
    for (const c of FOREIGN_CURRENCIES) {
      const v = ngnPer[c];
      if (!v) continue;
      const prev = await latest(c, 'AUTOMATIC');
      if (prev) {
        const change = Math.abs(v - Number(prev.rate)) / Number(prev.rate);
        if (change > MAX_AUTO_JUMP) {
          skipped.push(`${c}: ${Math.round(change * 100)}% change from the previous automatic rate (not used; check and enter a manual rate if correct)`);
          continue;
        }
      }
      const row = await prisma.exchangeRate.create({
        data: { baseCurrency: c, quoteCurrency: 'NGN', rate: new Prisma.Decimal(v.toFixed(6)), kind: 'AUTOMATIC', source, observedAt, createdById: actor.id ?? null, createdByName: actor.name },
        select: { id: true },
      });
      recorded.push({ currency: c, rate: v, id: row.id });
    }
    await saveAutoStatus({ lastAttemptAt: attemptAt, lastSuccessAt: recorded.length ? attemptAt : previous.lastSuccessAt, lastError: skipped.length && !recorded.length ? 'No rate was used (see skipped).' : null, skipped });
    return { recorded, skipped, error: null };
  } catch (e) {
    const message = e instanceof Error ? (e.name === 'TimeoutError' ? 'The provider did not answer in time.' : e.message) : 'Unknown error.';
    await saveAutoStatus({ ...previous, lastAttemptAt: attemptAt, lastError: message.slice(0, 300) }).catch(() => undefined);
    return { recorded: [], skipped: [], error: message };
  }
}

let inFlight: Promise<unknown> | null = null;

/**
 * When automatic updates are on and the newest automatic rate is older than the configured age,
 * starts one background update (at most one at a time per process, and not again for 15 minutes
 * after a failure). Never delays the caller.
 */
export async function refreshIfStale(setting?: CurrencySetting) {
  try {
    const s = setting ?? (await getCurrencySetting());
    if (!s.autoEnabled || inFlight) return;
    const newest = await prisma.exchangeRate.findFirst({ where: { kind: 'AUTOMATIC', quoteCurrency: 'NGN' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    if (newest && Date.now() - newest.createdAt.getTime() < s.autoMaxAgeHours * 3600_000) return;
    const status = await getAutoStatus();
    if (status.lastError && status.lastAttemptAt && Date.now() - new Date(status.lastAttemptAt).getTime() < RETRY_AFTER_FAILURE_MS) return;
    inFlight = refreshAutomaticRates().finally(() => (inFlight = null));
  } catch (e) {
    console.error('[rates] background refresh check failed', e instanceof Error ? e.message : e);
  }
}

/** Snapshot stored on an order (information only; the order is charged in its own currency). */
export function ratesSnapshot(rates: RateMap): Prisma.InputJsonValue | undefined {
  return Object.keys(rates).length ? (rates as unknown as Prisma.InputJsonValue) : undefined;
}
