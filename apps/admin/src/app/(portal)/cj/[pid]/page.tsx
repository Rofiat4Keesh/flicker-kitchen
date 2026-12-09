/* eslint-disable @next/next/no-img-element -- CJ images are previewed from CJ's CDN; importing copies them into the shop's storage. */
import Link from 'next/link';
import { prisma } from '@flicker/db';
import { CjImportButton } from '@/components/CjForms';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatMoney } from '@/lib/format';
import { CJ_SUPPLIER_NAME, cjConfigured, cjSellingPriceNgn, getCjProduct, getCjSettings, usdRate } from '@/server/cj';

export const metadata = { title: 'CJdropshipping product' };

export default async function CjProductPage({ params }: { params: Promise<{ pid: string }> }) {
  await requireAdmin('products:manage');
  const { pid } = await params;
  const back = <p className="mb-2 text-sm"><Link href="/cj" className="fk-link">← CJdropshipping</Link></p>;
  if (!cjConfigured()) return <>{back}<Notice tone="warn">CJdropshipping is not connected (CJ_API_KEY is not set).</Notice></>;
  let product;
  try {
    product = await getCjProduct({ pid: decodeURIComponent(pid).slice(0, 64) });
  } catch (e) {
    return <>{back}<Notice tone="warn">{e instanceof Error ? e.message : 'Could not load this product.'}</Notice></>;
  }
  const [settings, rate, categories, supplier] = await Promise.all([
    getCjSettings(), usdRate(),
    prisma.category.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } }),
  ]);
  const imported = supplier ? await prisma.product.findMany({ where: { supplierId: supplier.id, supplierSku: { in: product.variants.map((v) => v.sku) } }, select: { id: true, supplierSku: true } }) : [];
  return (
    <>
      {back}
      <PageHeader title={product.name} description={`CJ product ${product.sku}${product.category ? ` · ${product.category}` : ''}. Importing creates a Draft product with the images, weight, size, stock and price; review it, then publish.`} />
      {!rate && <div className="mb-4"><Notice tone="warn">Record a USD rate on the <Link className="fk-link" href="/currency">Currency page</Link> before importing.</Notice></div>}
      <div className="mb-6 flex gap-3 overflow-x-auto">
        {product.images.slice(0, 6).map((u) => <img key={u} src={u} alt="" referrerPolicy="no-referrer" className="h-28 w-28 shrink-0 rounded-xl bg-stone-100 object-cover" />)}
      </div>
      <TableWrap caption="Variants">
        <thead><tr><th scope="col">Variant</th><th scope="col">CJ SKU</th><th scope="col">CJ price</th><th scope="col">Our price ({settings.markupPercent}% markup)</th><th scope="col">CJ stock</th><th scope="col">Weight</th><th scope="col">Import</th></tr></thead>
        <tbody className="divide-y divide-stone-100" data-testid="cj-variants">
          {product.variants.map((v) => {
            const done = imported.find((i) => i.supplierSku === v.sku);
            return (
              <tr key={v.vid}>
                <td>{v.key ?? v.name}</td>
                <td className="font-mono text-xs">{v.sku}</td>
                <td className="tabular-nums">US${v.costUsd.toFixed(2)}</td>
                <td className="tabular-nums font-semibold">{rate && v.costUsd > 0 ? formatMoney(cjSellingPriceNgn(v.costUsd, settings.markupPercent, rate.ngnPer), 'NGN', { whole: true }) : '—'}</td>
                <td className="tabular-nums">{v.stock.toLocaleString('en-NG')}</td>
                <td className="tabular-nums">{v.weightG ? `${Math.round(v.weightG)} g` : '—'}</td>
                <td>{done ? <Link className="fk-link" href={`/products/${done.id}`}>Imported: open</Link> : <CjImportButton pid={product.pid} vid={v.vid} label={v.key ?? v.sku} categories={categories} />}</td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      {product.description && <section className="fk-card mt-6"><h2 className="mb-2 text-lg font-semibold text-flicker-indigo">CJ description</h2><p className="whitespace-pre-line text-sm text-stone-700">{product.description.slice(0, 3000)}</p></section>}
    </>
  );
}
