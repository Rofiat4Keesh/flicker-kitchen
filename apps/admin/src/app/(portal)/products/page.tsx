import Link from 'next/link';
import { placeholderImage } from '@/lib/placeholders';
import PublishToggle from '@/components/PublishToggle';
import { Badge, EmptyState, PageHeader, Pagination, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { adminAssetUrl } from '@/lib/config';
import { formatMoney } from '@/lib/format';
import { productListQuery } from '@/lib/validation';
import { listCategories } from '@/server/categories';
import { listProducts } from '@/server/products';

export const metadata = { title: 'Products' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin('products:manage');
  const sp = await searchParams;
  const parsed = productListQuery.safeParse(sp);
  const q = parsed.success ? parsed.data : { page: 1 };
  const [result, categories] = await Promise.all([listProducts(q), listCategories()]);
  return (
    <>
      <PageHeader title="Products" description={`${result.total} product(s). Only Active products are visible in the shop: use Publish to show a product.`} actions={<><Link href="/products/variant-suggestions" className="fk-btn-secondary" data-testid="variant-suggestions-link">Variant suggestions</Link><Link href="/products/new" className="fk-btn-primary">Add product</Link></>} />
      <form className="mb-4 grid gap-3 rounded-2xl bg-white p-4 shadow-soft sm:grid-cols-4" role="search" aria-label="Filter products">
        <div className="sm:col-span-2">
          <label htmlFor="q" className="fk-label">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Name, SKU or slug" className="fk-input" />
        </div>
        <div>
          <label htmlFor="status" className="fk-label">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ''} className="fk-input">
            <option value="">All</option><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option><option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div>
          <label htmlFor="categoryId" className="fk-label">Category</label>
          <select id="categoryId" name="categoryId" defaultValue={sp.categoryId ?? ''} className="fk-input">
            <option value="">All</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="flex gap-2 sm:col-span-4">
          <button type="submit" className="fk-btn-primary">Apply filters</button>
          <Link href="/products" className="fk-btn-secondary">Reset</Link>
        </div>
      </form>
      {result.items.length === 0 ? (
        <EmptyState title="No products found"><Link className="fk-link" href="/products/new">Add your first product</Link></EmptyState>
      ) : (
        <TableWrap caption="Products">
          <thead><tr><th scope="col"><span className="sr-only">Image</span></th><th scope="col">Name</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">In shop</th><th scope="col" className="text-right">Price</th><th scope="col" className="text-right">Stock</th><th scope="col">Flags</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {result.items.map((p) => (
              <tr key={p.id}>
                <td className="w-14">
                  {p.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={adminAssetUrl(p.images[0].url)} alt="" className="h-12 w-12 rounded-lg object-cover" />
                  ) : (
                    // Category placeholder tile, never stored as a product image ("No image yet" is shown beside it).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={placeholderImage(p.category?.name, '/admin')} alt="" title="Placeholder: no product photo yet" className="h-12 w-12 rounded-lg object-cover opacity-80 ring-1 ring-dashed ring-stone-300" data-testid="admin-placeholder-thumb" />
                  )}
                </td>
                <td><Link className="fk-link" href={`/products/${p.id}`}>{p.name}</Link>{p.sku && <div className="text-xs text-stone-500">SKU {p.sku}</div>}{p._count.variants > 0 && <div className="text-xs font-medium text-flicker-indigo" data-testid="variant-count">{p._count.variants} variant{p._count.variants === 1 ? '' : 's'}</div>}</td>
                <td className="text-stone-600">{p.category?.name ?? '—'}</td>
                <td><Badge value={p.status} /></td>
                <td className="text-xs">
                  <div className="flex flex-col items-start gap-1">
                    {p.status === 'ACTIVE'
                      ? <span className="font-semibold text-emerald-800">Visible{p.images.length === 0 ? <span className="block font-normal text-amber-800">No image yet</span> : null}{p.stockQuantity === 0 ? <span className="block font-normal text-stone-600">Shown as out of stock</span> : null}</span>
                      : <span className="text-stone-600">{p.status === 'DRAFT' ? 'Hidden (Draft)' : 'Hidden (Archived)'}</span>}
                    <PublishToggle productId={p.id} status={p.status} name={p.name} />
                  </div>
                </td>
                <td className="text-right tabular-nums">{formatMoney(p.priceAmount, p.priceCurrency)}</td>
                <td className="text-right tabular-nums">{p.stockQuantity}</td>
                <td className="space-x-1 whitespace-nowrap text-xs">{p.isFeatured && <Badge value="FEATURED" label="Featured" />}{p.isNewArrival && <Badge value="NEW" label="New" />}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} basePath="/products" params={{ q: sp.q, status: sp.status, categoryId: sp.categoryId }} />
    </>
  );
}
