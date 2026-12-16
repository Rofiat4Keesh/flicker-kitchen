import Link from 'next/link';
import type { VariantSuggestionStatus } from '@flicker/db';
import { EmptyState, Notice, PageHeader } from '@/components/ui';
import { ScanButton, SuggestionCard, type SuggestionItem } from '@/components/VariantSuggestions';
import { requireAdmin } from '@/lib/auth/current';
import { adminAssetUrl } from '@/lib/config';
import { formatMoney } from '@/lib/format';
import { listSuggestions } from '@/server/variant-suggestions';

export const metadata = { title: 'Variant suggestions' };
export const dynamic = 'force-dynamic';

const TABS: { status: VariantSuggestionStatus; label: string }[] = [
  { status: 'PENDING', label: 'Waiting for review' },
  { status: 'APPROVED', label: 'Grouped' },
  { status: 'REJECTED', label: 'Kept separate' },
  { status: 'SUPERSEDED', label: 'Replaced' },
];

export default async function VariantSuggestionsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin('products:manage');
  const sp = await searchParams;
  const status = TABS.find((t) => t.status === sp.status)?.status ?? 'PENDING';
  const { items, counts } = await listSuggestions(status);
  const shown: SuggestionItem[] = items.map((s) => ({
    id: s.id, title: s.title, source: s.source, optionNames: s.optionNames, parentProductId: s.parentProductId, proposal: s.proposal,
    products: s.products.map((p) => ({ id: p.id, name: p.name, status: p.mergedIntoId ? 'Grouped' : p.status, sku: p.sku, supplierSku: p.supplierSku, price: formatMoney(p.priceAmount, p.priceCurrency, { whole: true }), stock: p.stockQuantity, image: p.images[0] ? adminAssetUrl(p.images[0].url) : null, orders: p._count.orderItems })),
  }));
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/products" className="fk-link">← Products</Link></p>
      <PageHeader
        title="Variant suggestions"
        description="Separate listings that look like options of one product (for example one CJ product imported once per colour). Nothing changes until you approve: approving makes one product page where customers choose the option, and each option keeps its own SKU, CJ mapping, price, stock, weight and photo."
        actions={<ScanButton />}
      />
      <div className="mb-4"><Notice>The scheduled automation also looks for new groups on every run. It only adds suggestions here; it never groups or publishes anything.</Notice></div>
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Suggestion status">
        {TABS.map((t) => (
          <Link key={t.status} href={`/products/variant-suggestions?status=${t.status}`} aria-current={t.status === status ? 'page' : undefined} className={t.status === status ? 'fk-btn-primary' : 'fk-btn-secondary'} data-testid={`tab-${t.status}`}>
            {t.label} ({counts[t.status] ?? 0})
          </Link>
        ))}
      </nav>
      {shown.length === 0
        ? <EmptyState title={status === 'PENDING' ? 'No suggestions waiting' : 'Nothing here yet'}>Use “Look for related listings” to check the catalogue now.</EmptyState>
        : <div className="space-y-4">{shown.map((s) => <SuggestionCard key={s.id} s={s} editable={status === 'PENDING'} />)}</div>}
    </>
  );
}
