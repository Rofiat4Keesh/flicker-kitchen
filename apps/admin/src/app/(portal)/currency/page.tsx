import { ExchangeRateForm, UsdDisplayToggle } from '@/components/CurrencyForms';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { currentRate, getCurrencySetting, rateHistory } from '@/server/currency';

export const metadata = { title: 'Currency' };

export default async function CurrencyPage() {
  await requireAdmin('pricing:manage');
  const [rate, setting, history] = await Promise.all([currentRate(), getCurrencySetting(), rateHistory()]);
  return (
    <>
      <PageHeader title="Currency and exchange rate" description="Product prices are set in their own currency (normally naira). US dollar prices in the shop are approximate conversions using the rate recorded here." />
      <div className="mb-6"><Notice>No rate is built in or fetched automatically. Record the rate from a source you trust, with its date. Orders keep the amounts and rate used when they were placed; recording a new rate never changes existing orders.</Notice></div>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <section className="fk-card" aria-labelledby="cur">
            <h2 id="cur" className="text-lg font-semibold text-flicker-indigo">Current rate</h2>
            {rate ? (
              <p className="mt-2 text-2xl font-semibold text-flicker-indigo">1 USD = ₦{Number(rate.rate).toLocaleString('en-NG', { maximumFractionDigits: 6 })}</p>
            ) : <p className="mt-2 text-stone-600">No rate recorded. The shop shows naira only.</p>}
            {rate && <p className="mt-1 text-sm text-stone-600">Source: {rate.source} · dated {formatDate(rate.observedAt, false)} · recorded by {rate.createdByName}, {formatDate(rate.createdAt)}</p>}
            <div className="mt-4 flex items-center gap-2 text-sm">US dollar prices in the shop: <Badge value={setting.usdDisplayEnabled ? 'ACTIVE' : 'ARCHIVED'} label={setting.usdDisplayEnabled ? 'Shown' : 'Hidden'} /></div>
            <div className="mt-3"><UsdDisplayToggle enabled={setting.usdDisplayEnabled} hasRate={Boolean(rate)} /></div>
          </section>
          <section className="fk-card" aria-labelledby="new-rate"><h2 id="new-rate" className="mb-4 text-lg font-semibold text-flicker-indigo">Record a new rate</h2><ExchangeRateForm /></section>
        </div>
        <section className="xl:col-span-3" aria-labelledby="hist">
          <h2 id="hist" className="mb-3 text-lg font-semibold text-flicker-indigo">Rate history</h2>
          <TableWrap caption="Exchange rate history">
            <thead><tr><th scope="col">Recorded</th><th scope="col" className="text-right">NGN per USD</th><th scope="col">Source</th><th scope="col">Rate date</th><th scope="col">By</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {history.length === 0 ? <tr><td colSpan={5} className="text-center text-stone-500">No rates recorded yet.</td></tr> : history.map((r) => (
                <tr key={r.id}><td className="text-stone-600">{formatDate(r.createdAt)}</td><td className="text-right tabular-nums">{Number(r.rate).toLocaleString('en-NG', { maximumFractionDigits: 6 })}</td><td>{r.source}{r.note && <div className="text-xs text-stone-500">{r.note}</div>}</td><td className="text-stone-600">{formatDate(r.observedAt, false)}</td><td className="text-stone-600">{r.createdByName}</td></tr>
              ))}
            </tbody>
          </TableWrap>
        </section>
      </div>
    </>
  );
}
