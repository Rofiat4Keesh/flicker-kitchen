import Link from 'next/link';
import StockAdjustForm from '@/components/StockAdjustForm';
import { Badge, EmptyState, PageHeader, Pagination, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { listInventory } from '@/server/inventory';

export const metadata = { title: 'Stock' };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('inventory:manage');
  const sp = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const r = await listInventory({ q: sp.q?.slice(0, 200) || null, lowStock: sp.lowStock === '1', includeArchived: sp.archived === '1', page });
  return (
    <>
      <PageHeader title="Stock" description={`Stock levels for ${r.total} product(s). Low stock means ${r.threshold} or fewer units.`} />
      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-soft" role="search" aria-label="Filter inventory">
        <div className="min-w-[14rem] flex-1">
          <label htmlFor="q" className="fk-label">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Name or SKU" className="fk-input" />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lowStock" value="1" defaultChecked={sp.lowStock === '1'} className="h-4 w-4 accent-flicker-indigo" /> Low stock only</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === '1'} className="h-4 w-4 accent-flicker-indigo" /> Include archived</label>
        <button type="submit" className="fk-btn-primary">Apply</button>
        <Link href="/inventory" className="fk-btn-secondary">Reset</Link>
      </form>
      {r.items.length === 0 ? (
        <EmptyState title={sp.lowStock === '1' ? 'No low-stock products' : 'No products found'} />
      ) : (
        <TableWrap caption="Inventory">
          <thead><tr><th scope="col">Product</th><th scope="col">Supplier (internal)</th><th scope="col">Status</th><th scope="col" className="text-right">In stock</th><th scope="col">Adjust</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {r.items.map((p) => (
              <tr key={p.id}>
                <td><Link className="fk-link" href={`/products/${p.id}`}>{p.name}</Link>{p.sku && <div className="text-xs text-stone-500">SKU {p.sku}</div>}<Link className="text-xs text-flicker-indigo underline" href={`/inventory/${p.id}`}>Stock history</Link></td>
                <td className="text-xs text-stone-600">{p.supplierName ?? '—'}{p.supplierSku && <div>{p.supplierSku}</div>}</td>
                <td><Badge value={p.status} /></td>
                <td className={`text-right text-base font-semibold tabular-nums ${p.stockQuantity <= r.threshold ? 'text-[#9a4528]' : 'text-stone-800'}`}>
                  {p.stockQuantity}
                  {p.stockQuantity <= r.threshold && <span className="sr-only"> (low stock)</span>}
                </td>
                <td>{p._count.variants > 0
                  ? <Link className="fk-btn-secondary py-1.5" href={`/inventory/${p.id}`}>Adjust {p._count.variants} variant(s)</Link>
                  : <StockAdjustForm productId={p.id} productName={p.name} />}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={r.page} pageCount={r.pageCount} basePath="/inventory" params={{ q: sp.q, lowStock: sp.lowStock, archived: sp.archived }} />
    </>
  );
}
