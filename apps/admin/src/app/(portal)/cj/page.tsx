/* eslint-disable @next/next/no-img-element -- CJ catalogue thumbnails are shown from CJ's CDN for browsing only; imported images are copied into the shop's storage. */
import Link from 'next/link';
import { CjAutoOrderSwitch, CjDispatchForm, CjMarkupForm, CjOrdersSyncButton, CjSyncButton, CjTestButton } from '@/components/CjForms';
import { cjOrderMode, cjShipTo, cjSupplierPaymentsEnabled, listCjOrderQueue, SUPPLIER_ORDER_LABEL } from '@/server/cj-orders';
import { EmptyState, Notice, PageHeader, Pagination } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { getKitchenSelection, pendingCandidateCount } from '@/server/cj-kitchen';
import { cjConfigured, cjLookalikeEnvNames, cjLinkedCount, cjSellingPriceNgn, getCjSettings, searchCj, SYNC_BATCH, usdRate } from '@/server/cj';

export const metadata = { title: 'CJdropshipping' };

export default async function CjPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin('products:manage');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 200);
  const page = Math.min(1000, Math.max(1, Number(sp.page) || 1));
  const configured = cjConfigured();
  const lookalikes = configured ? [] : cjLookalikeEnvNames();
  const [settings, rate, linked, queue, kitchen, pending] = await Promise.all([getCjSettings(), usdRate(), cjLinkedCount(), listCjOrderQueue(), getKitchenSelection(), pendingCandidateCount()]);
  // Kitchen utensils only: search runs inside one chosen CJ category, and results outside the chosen ones are dropped.
  const kitchenIds = new Set(kitchen.categories.map((c) => c.id));
  const cat = kitchen.categories.find((c) => c.id === sp.cat) ?? kitchen.categories[0] ?? null;
  const mode = cjOrderMode();
  const canApprove = can(admin.role, 'supplierOrders:approve');
  let results: Awaited<ReturnType<typeof searchCj>> | null = null;
  let error: string | null = null;
  if (configured && cat && (q || sp.browse)) {
    try {
      results = await searchCj({ keyWord: q || null, page, categoryId: cat.id });
      results = { ...results, items: results.items.filter((i) => i.categoryId && kitchenIds.has(i.categoryId)) };
    } catch (e) {
      error = e instanceof Error ? e.message : 'CJdropshipping could not be reached.';
    }
  }
  const ourPrice = (usd: string) => {
    const cost = Number(String(usd).split(/[–-]/)[0]);
    const range = /[–-]/.test(String(usd));
    return rate && cost > 0 ? `${range ? 'from ' : ''}${formatMoney(cjSellingPriceNgn(cost, settings.markupPercent, rate.ngnPer), 'NGN', { whole: true })}` : '—';
  };
  return (
    <>
      <PageHeader title="CJdropshipping" description="Kitchen utensils from your CJdropshipping catalogue. New products wait in Kitchen utensils review until an admin approves them; prices are CJ's US-dollar cost plus your markup, converted to naira at the shop's current USD rate." />
      <div className="mb-6"><Notice><span data-testid="kitchen-review-link"><strong>{pending}</strong> kitchen utensil(s) waiting for review.</span> <Link className="fk-link font-semibold" href="/cj/review">Open Kitchen utensils review</Link> to approve products before they appear in the shop.</Notice></div>
      {!configured && (
        <div className="mb-6"><Notice tone="warn"><span data-testid="cj-not-configured">Not connected: this Admin Portal does not have <code>CJ_API_KEY</code>, so search is switched off.</span> In Coolify, open the <strong>Admin</strong> application (not the Storefront), add <code>CJ_API_KEY</code> (your key from CJdropshipping → Authorization → API) as a runtime environment variable, then <strong>Redeploy</strong> (a restart alone does not load new variables). The key is never shown or stored in the database.{lookalikes.length > 0 && <> This service has similar variables named <code data-testid="cj-lookalikes">{lookalikes.join(', ')}</code>: rename the right one to <code>CJ_API_KEY</code>.</>}</Notice></div>
      )}
      {!rate && <div className="mb-6"><Notice tone="warn">No USD exchange rate is recorded. <Link className="fk-link" href="/currency">Record one on the Currency page</Link> before importing: CJ prices are in US dollars.</Notice></div>}
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <section className="fk-card space-y-3" aria-labelledby="pricing">
          <h2 id="pricing" className="text-lg font-semibold text-flicker-indigo">Pricing</h2>
          <p className="text-sm text-stone-700" data-testid="cj-pricing">
            Selling price = CJ price × {(1 + settings.markupPercent / 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '')} (markup {settings.markupPercent}%) × {rate ? `₦${rate.ngnPer.toLocaleString('en-NG')} per US$ (${rate.source})` : 'USD rate (not set)'}, rounded up to the whole naira.
          </p>
          {can(admin.role, 'pricing:manage') ? <CjMarkupForm markupPercent={settings.markupPercent} /> : <p className="text-xs text-stone-500">Only staff who manage pricing can change the markup.</p>}
          {settings.updatedByName && <p className="text-xs text-stone-500">Last changed by {settings.updatedByName}.</p>}
        </section>
        <section className="fk-card space-y-3" aria-labelledby="sync">
          <h2 id="sync" className="text-lg font-semibold text-flicker-indigo">Imported products</h2>
          <p className="text-sm text-stone-700">{linked} product(s) linked to CJdropshipping (<Link className="fk-link" href="/products?q=CJ">see products</Link>). Updating refreshes each one&apos;s CJ price (with the current markup and USD rate) and CJ stock, {SYNC_BATCH} at a time.</p>
          <CjSyncButton disabled={!configured || !rate || linked === 0} />
        </section>
      </div>
      <section className="fk-card mb-6 space-y-3" aria-labelledby="cj-orders">
        <h2 id="cj-orders" className="text-lg font-semibold text-flicker-indigo">Supplier orders</h2>
        <p className="text-sm text-stone-700" data-testid="cj-order-mode">
          <span className={`mr-1 rounded-full px-2 py-0.5 text-xs font-semibold ${mode === 'live' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{mode === 'live' ? 'LIVE' : 'SANDBOX'}</span>
          {settings.autoOrder ? <><strong data-testid="cj-auto-on">Automatic ordering is ON:</strong> paid orders containing CJ products are sent to CJ automatically within a few minutes; any the rules refuse stay below for an admin. CJ ships</> : <>Paid orders containing CJ products wait here for an admin. Nothing is sent to CJ until an admin approves the order; CJ then ships</>} {cjShipTo() === 'customer' ? 'directly to the customer' : `to "${cjShipTo()}" (unsupported: set CJ_SHIP_TO=customer)`}.
          {' '}{mode === 'live' ? 'Live mode places real CJ orders and only accepts orders with a real (non-test) payment.' : 'Sandbox mode creates simulated CJ orders: nothing is bought or shipped.'}
          {' '}{mode === 'live' && !cjSupplierPaymentsEnabled() ? 'CJ is not paid automatically: pay each order in your CJ account.' : mode === 'live' ? 'The CJ balance is charged after approval (CJ_SUPPLIER_PAYMENTS=true).' : ''}
        </p>
        <h3 className="font-semibold text-flicker-indigo">Awaiting approval ({queue.awaiting.length})</h3>
        {queue.awaiting.length === 0 ? <p className="text-sm text-stone-600" data-testid="cj-awaiting-empty">No paid orders are waiting.</p> : (
          <ul className="divide-y divide-stone-200 text-sm" data-testid="cj-awaiting">
            {queue.awaiting.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><Link className="fk-link font-semibold" href={`/orders/${o.id}`}>{o.orderNumber}</Link> · {o.contactName ?? 'Customer'} · {o.shippingCountry ?? 'NG'} · {formatMoney(o.total, o.currency)}{o.paymentTestMode ? ' · test payment' : ''}{o.paidAt ? ` · paid ${formatDate(o.paidAt)}` : ''}</span>
                <Link className="fk-btn-secondary" href={`/orders/${o.id}#cj`}>{canApprove ? 'Review and approve' : 'View'}</Link>
              </li>
            ))}
          </ul>
        )}
        <h3 className="font-semibold text-flicker-indigo">Recent supplier orders</h3>
        {queue.recent.length === 0 ? <p className="text-sm text-stone-600">None yet.</p> : (
          <ul className="divide-y divide-stone-200 text-sm" data-testid="cj-recent">
            {queue.recent.map((so) => (
              <li key={so.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span><Link className="fk-link font-semibold" href={`/orders/${so.orderId}#cj`}>{so.order.orderNumber}</Link> · {SUPPLIER_ORDER_LABEL[so.status]}{so.sandbox ? ' · sandbox' : ''}{so.externalId ? ` · CJ ${so.externalId}` : ''}{so.trackingNumber ? ` · tracking ${so.trackingNumber}` : ''}</span>
                {so.lastError && <span className="text-xs text-red-700">{so.lastError}</span>}
              </li>
            ))}
          </ul>
        )}
        {canApprove && <div className="border-t border-stone-200 pt-3"><h3 className="mb-2 font-semibold text-flicker-indigo">Automatic supplier ordering: {settings.autoOrder ? 'on' : 'off'}</h3><CjAutoOrderSwitch autoOrder={settings.autoOrder} /></div>}
        {canApprove && configured && <CjOrdersSyncButton />}
        {can(admin.role, 'pricing:manage') && (
          <div className="border-t border-stone-200 pt-3">
            <h3 className="mb-2 font-semibold text-flicker-indigo">Dispatch settings</h3>
            <CjDispatchForm fromCountryCode={settings.fromCountryCode} logisticName={settings.logisticName} />
          </div>
        )}
      </section>
      <form method="get" className="fk-card mb-4 flex flex-wrap items-end gap-3" role="search" aria-label="Search CJdropshipping">
        <div className="min-w-56"><label htmlFor="cat" className="fk-label">Kitchen-utensil category</label>
          <select id="cat" name="cat" defaultValue={cat?.id ?? ''} className="fk-input" disabled={!configured || !kitchen.categories.length}>
            {kitchen.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="min-w-64 flex-1"><label htmlFor="q" className="fk-label">Search CJ kitchen utensils</label><input id="q" name="q" defaultValue={q} placeholder="e.g. non-stick pan, knife set" className="fk-input" disabled={!configured} aria-describedby={configured ? undefined : 'cj-search-off'} /></div>
        <button className="fk-btn-primary" type="submit" disabled={!configured}>Search</button>
        {configured && <button className="fk-btn-secondary" type="submit" name="browse" value="1" formNoValidate>Browse this category</button>}
        {configured && !kitchen.categories.length && <p className="w-full text-sm text-amber-900">Choose the kitchen-utensil categories on <Link className="fk-link" href="/cj/review">Kitchen utensils review</Link> first{kitchen.error ? ` (${kitchen.error})` : ''}.</p>}
        {!configured && <p id="cj-search-off" className="w-full text-sm text-red-700" data-testid="cj-search-off">Search is off because <code>CJ_API_KEY</code> is missing on the Admin service (see the notice above).</p>}
      </form>
      <div className="mb-6"><CjTestButton /></div>
      {error && <div className="mb-4"><Notice tone="warn">{error}</Notice></div>}
      {results && (results.items.length === 0 ? <EmptyState title="No CJ products found">Try another search word.</EmptyState> : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" data-testid="cj-results">
            {results.items.map((p) => (
              <li key={p.pid} className="fk-card flex flex-col gap-2">
                {p.image && <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-xl bg-stone-100 object-cover" />}
                <p className="font-semibold text-flicker-indigo">{p.name}</p>
                <p className="text-xs text-stone-500">{p.sku}{p.category ? ` · ${p.category}` : ''}</p>
                <p className="text-sm">CJ price US${p.costUsd} → <span className="font-semibold">{ourPrice(p.costUsd)}</span></p>
                <Link className="fk-btn-secondary mt-auto text-center" href={`/cj/${encodeURIComponent(p.pid)}`}>View variants and import</Link>
              </li>
            ))}
          </ul>
          <Pagination page={results.page} pageCount={results.pageCount} basePath="/cj" params={{ q, cat: cat?.id, browse: q ? undefined : '1' }} />
        </>
      ))}
    </>
  );
}
