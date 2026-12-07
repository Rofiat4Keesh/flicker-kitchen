import { FOREIGN_CURRENCIES } from '@flicker/db/currency';
import { autoSourceLabel, getAutoStatus, refreshIfStale } from '@flicker/db/rates';
import { CurrencySettingsForm, ExchangeRateForm, RefreshRatesButton } from '@/components/CurrencyForms';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { getCurrencySetting, getEffectiveRates, rateHistory } from '@/server/currency';

export const metadata = { title: 'Currency' };

const NAMES = { USD: 'US dollar', GBP: 'British pound', EUR: 'Euro' } as const;
const fmt = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 6 });

export default async function CurrencyPage() {
  await requireAdmin('pricing:manage');
  const setting = await getCurrencySetting();
  void refreshIfStale(setting);
  const [{ detail }, history, auto] = await Promise.all([getEffectiveRates(setting), rateHistory(), getAutoStatus()]);
  const hasRate = Object.fromEntries(FOREIGN_CURRENCIES.map((c) => [c, { manual: Boolean(detail[c]?.manual), automatic: Boolean(detail[c]?.automatic) }])) as Record<(typeof FOREIGN_CURRENCIES)[number], { manual: boolean; automatic: boolean }>;
  return (
    <>
      <PageHeader title="Currency and exchange rates" description="Prices are set and charged in naira (or the product's own currency). US dollar, British pound and euro prices in the shop are approximate conversions using the rates in force below." />
      <div className="mb-6"><Notice>Rates come from staff (manual) or from the automatic provider: <strong>{autoSourceLabel()}</strong>. A manual rate always overrides the automatic rate for its currency until you switch it back. Orders keep the rates in force when they were placed; new rates never change existing orders.</Notice></div>
      <section className="mb-6 grid gap-4 md:grid-cols-3" aria-label="Rates in force">
        {FOREIGN_CURRENCIES.map((c) => {
          const d = detail[c];
          const shown = setting.enabled.includes(c) && Boolean(d);
          return (
            <div key={c} className="fk-card space-y-2" data-testid={`rate-${c}`}>
              <div className="flex items-center justify-between"><h2 className="text-sm font-semibold uppercase tracking-wide text-stone-600">{c} · {NAMES[c]}</h2><Badge value={shown ? 'ACTIVE' : 'ARCHIVED'} label={shown ? 'Shown in shop' : 'Hidden'} /></div>
              {d ? (
                <>
                  <p className="text-2xl font-semibold text-flicker-indigo">1 {c} = ₦{fmt(d.ngnPer)}</p>
                  <p className="text-xs text-stone-600"><Badge value={d.kind === 'MANUAL' ? 'FEATURED' : 'NEW'} label={d.kind === 'MANUAL' ? 'Manual override' : 'Automatic'} /> {d.source} · dated {formatDate(new Date(d.observedAt), false)}</p>
                  {d.kind === 'MANUAL' && d.automatic && <p className="text-xs text-stone-500">Latest automatic: ₦{fmt(Number(d.automatic.rate))} ({formatDate(d.automatic.createdAt)})</p>}
                  {d.kind === 'AUTOMATIC' && d.manual && <p className="text-xs text-stone-500">Manual rate ₦{fmt(Number(d.manual.rate))} is not in use (set to automatic).</p>}
                </>
              ) : <p className="text-sm text-stone-600">No rate yet. Prices are not shown in {c}.</p>}
            </div>
          );
        })}
      </section>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <section className="fk-card space-y-4" aria-labelledby="settings">
            <h2 id="settings" className="text-lg font-semibold text-flicker-indigo">Shop currencies and automatic rates</h2>
            <div className="rounded-xl bg-flicker-grey/50 p-3 text-xs text-stone-700">
              Automatic updates: <strong>{setting.autoEnabled ? `on, every ${setting.autoMaxAgeHours} h` : 'off'}</strong>
              {auto.lastSuccessAt && <> · last success {formatDate(new Date(auto.lastSuccessAt))}</>}
              {auto.lastAttemptAt && <> · last attempt {formatDate(new Date(auto.lastAttemptAt))}</>}
              {auto.lastError && <div className="mt-1 text-red-700" role="status">Last error: {auto.lastError}</div>}
              {auto.skipped && auto.skipped.length > 0 && <div className="mt-1 text-amber-800">Skipped: {auto.skipped.join('; ')}</div>}
            </div>
            <RefreshRatesButton />
            <CurrencySettingsForm initial={{ enabled: setting.enabled, useManual: setting.useManual, autoEnabled: setting.autoEnabled, autoMaxAgeHours: setting.autoMaxAgeHours }} hasRate={hasRate} />
          </section>
          <section className="fk-card" aria-labelledby="new-rate"><h2 id="new-rate" className="mb-4 text-lg font-semibold text-flicker-indigo">Record a manual rate</h2><ExchangeRateForm /></section>
        </div>
        <section className="xl:col-span-3" aria-labelledby="hist">
          <h2 id="hist" className="mb-3 text-lg font-semibold text-flicker-indigo">Rate history</h2>
          <TableWrap caption="Exchange rate history">
            <thead><tr><th scope="col">Recorded</th><th scope="col">Currency</th><th scope="col" className="text-right">Naira per unit</th><th scope="col">Type</th><th scope="col">Source</th><th scope="col">Rate date</th><th scope="col">By</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {history.length === 0 ? <tr><td colSpan={7} className="text-center text-stone-500">No rates recorded yet.</td></tr> : history.map((r) => (
                <tr key={r.id}><td className="text-stone-600">{formatDate(r.createdAt)}</td><td>{r.baseCurrency}</td><td className="text-right tabular-nums">{fmt(Number(r.rate))}</td><td>{r.kind === 'AUTOMATIC' ? 'Automatic' : 'Manual'}</td><td>{r.source}{r.note && <div className="text-xs text-stone-500">{r.note}</div>}</td><td className="text-stone-600">{formatDate(r.observedAt, false)}</td><td className="text-stone-600">{r.createdByName}</td></tr>
              ))}
            </tbody>
          </TableWrap>
        </section>
      </div>
    </>
  );
}
