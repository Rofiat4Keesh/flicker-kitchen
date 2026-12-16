import Link from 'next/link';
import { prisma, type CjCandidateStatus } from '@flicker/db';
import { KitchenCategoryPicker, KitchenRefreshButton, KitchenReviewBoard, type ReviewItem } from '@/components/CjKitchen';
import { EmptyState, Notice, PageHeader, Pagination } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatMoney } from '@/lib/format';
import { cjConfigured, usdRate } from '@/server/cj';
import { cjCategoryTree, getKitchenSelection, KITCHEN_AREA, listCandidates, MAX_VARIANTS_PER_APPROVAL, priceHelper, type CjCategory } from '@/server/cj-kitchen';

export const metadata = { title: 'Kitchen utensils review' };
export const dynamic = 'force-dynamic';

const TABS: { status: CjCandidateStatus; label: string }[] = [
  { status: 'PENDING', label: 'Waiting for review' },
  { status: 'APPROVED', label: 'Approved (in the shop)' },
  { status: 'REJECTED', label: 'Rejected' },
];

export default async function KitchenReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('products:manage');
  const sp = await searchParams;
  const status = (TABS.find((t) => t.status === sp.status)?.status ?? 'PENDING') as CjCandidateStatus;
  const page = Math.min(1000, Math.max(1, Number(sp.page) || 1));
  const search = (sp.q ?? '').trim().slice(0, 100) || null;
  const configured = cjConfigured();
  const [selection, list, price, rate, shopCategories] = await Promise.all([
    getKitchenSelection(),
    listCandidates({ status, categoryId: sp.cat || null, search, page }),
    priceHelper(),
    usdRate(),
    prisma.category.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  // Category picker: CJ's kitchen area (live tree), plus anything already chosen.
  let groups: { title: string; categories: CjCategory[] }[] = [];
  let treeError: string | null = null;
  if (configured) {
    try {
      const tree = await cjCategoryTree();
      const shown = tree.filter((c) => KITCHEN_AREA.test(c.second) || KITCHEN_AREA.test(c.name) || selection.categories.some((s) => s.id === c.id));
      const byGroup = new Map<string, CjCategory[]>();
      for (const c of shown) byGroup.set(`${c.first} › ${c.second}`, [...(byGroup.get(`${c.first} › ${c.second}`) ?? []), c]);
      groups = [...byGroup.entries()].map(([title, categories]) => ({ title, categories })).sort((a, b) => a.title.localeCompare(b.title));
    } catch (e) {
      treeError = e instanceof Error ? e.message : 'CJ categories could not be loaded.';
    }
  }
  const items: ReviewItem[] = list.items.map((c) => {
    const p = price(c.costUsd);
    return { id: c.id, pid: c.pid, name: c.name, sku: c.sku, image: c.image, costUsd: c.costUsd, category: c.cjCategoryName, price: p ? `${p.from ? 'from ' : ''}${formatMoney(p.ngn, 'NGN', { whole: true })}` : '— (no USD rate)', status: c.status, reviewedByName: c.reviewedByName, reviewNote: c.reviewNote, productIds: c.productIds };
  });
  const href = (s: CjCandidateStatus) => `/cj/review?status=${s}${sp.cat ? `&cat=${encodeURIComponent(sp.cat)}` : ''}`;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/cj" className="fk-link">← CJdropshipping</Link></p>
      <PageHeader
        title="Kitchen utensils review"
        description="Kitchen utensils found on CJdropshipping wait here. Nothing appears in the shop until you approve it: approving imports the product (images, stock, weight, size) at CJ cost plus your markup in naira and publishes it."
        actions={<KitchenRefreshButton disabled={!configured || selection.categories.length === 0} />}
      />
      <div className="mb-6 space-y-3">
        {!configured && <Notice tone="warn"><span data-testid="kitchen-not-configured">CJdropshipping is not connected yet.</span> Once your DevOps engineer adds <code>CJ_API_KEY</code> to the Admin service in Coolify (or saves it in API &amp; Integrations) and redeploys, kitchen utensils can be found here, and the scheduled automation adds new ones to this list on every run.</Notice>}
        {!rate && <Notice tone="warn">No USD exchange rate is recorded: <Link className="fk-link" href="/currency">record one on the Currency page</Link> before approving (CJ prices are in US dollars).</Notice>}
        <Notice>Only products in the CJ categories chosen below are listed, and each product is checked again against them before it is published. Approving imports up to {MAX_VARIANTS_PER_APPROVAL} variants (colours, sizes) of a product as one shop product, where customers choose the option; open “Details and variants” to import single variants instead.</Notice>
      </div>

      <details className="fk-card mb-6" open={selection.source !== 'saved'}>
        <summary className="cursor-pointer text-lg font-semibold text-flicker-indigo" data-testid="kitchen-selection-summary">
          Kitchen-utensil categories on CJ: {selection.categories.length ? `${selection.categories.length} chosen${selection.source === 'suggested' ? ' (suggested, not yet saved)' : ''}` : 'none'}
        </summary>
        <div className="mt-3 space-y-3">
          {selection.categories.length > 0 && <p className="text-sm text-stone-700" data-testid="kitchen-selection">{selection.categories.map((c) => c.name).join(' · ')}</p>}
          {selection.source === 'suggested' && <p className="text-sm text-stone-600">Suggested from CJ’s category list (utensils, tools, gadgets, cookware, bakeware, knives…). Check the list and save it to keep it.</p>}
          {selection.error && <p className="text-sm text-amber-900">{selection.error}</p>}
          {treeError && <p className="text-sm text-amber-900">{treeError}</p>}
          {groups.length > 0 && <KitchenCategoryPicker groups={groups} selected={selection.categories.map((c) => c.id)} />}
        </div>
      </details>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Review status">
        {TABS.map((t) => (
          <Link key={t.status} href={href(t.status)} aria-current={t.status === status ? 'page' : undefined} className={t.status === status ? 'fk-btn-primary' : 'fk-btn-secondary'} data-testid={`tab-${t.status}`}>
            {t.label} ({list.counts[t.status]})
          </Link>
        ))}
      </nav>
      <form method="get" className="fk-card mb-4 flex flex-wrap items-end gap-3" role="search" aria-label="Filter kitchen utensils">
        <input type="hidden" name="status" value={status} />
        <div className="min-w-56 flex-1"><label htmlFor="q" className="fk-label">Search name or SKU</label><input id="q" name="q" defaultValue={search ?? ''} className="fk-input" /></div>
        <div className="min-w-56"><label htmlFor="cat" className="fk-label">CJ category</label>
          <select id="cat" name="cat" defaultValue={sp.cat ?? ''} className="fk-input">
            <option value="">All kitchen-utensil categories</option>
            {selection.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <button className="fk-btn-secondary" type="submit">Filter</button>
      </form>

      {items.length === 0 ? (
        <EmptyState title={status === 'PENDING' ? 'Nothing waiting for review' : status === 'APPROVED' ? 'No approved products yet' : 'No rejected products'}>
          {status === 'PENDING' ? (configured ? 'Use “Find new kitchen utensils on CJ”, or wait for the next scheduled run.' : 'Products appear here once CJdropshipping is connected.') : ' '}
        </EmptyState>
      ) : (
        <>
          <KitchenReviewBoard items={items} status={status as 'PENDING' | 'APPROVED' | 'REJECTED'} shopCategories={shopCategories} canAct={configured || status !== 'PENDING'} />
          <Pagination page={page} pageCount={list.pageCount} basePath="/cj/review" params={{ status, q: search ?? undefined, cat: sp.cat }} />
        </>
      )}
    </>
  );
}
