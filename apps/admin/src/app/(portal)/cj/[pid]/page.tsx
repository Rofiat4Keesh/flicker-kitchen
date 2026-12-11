/* eslint-disable @next/next/no-img-element -- CJ images are previewed from CJ's CDN; importing copies them into the shop's storage. */
import Link from 'next/link';
import { prisma } from '@flicker/db';
import { CjImportButton } from '@/components/CjForms';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatMoney } from '@/lib/format';
import { getKitchenSelection } from '@/server/cj-kitchen';
import { CJ_SUPPLIER_NAME, cjConfigured, cjFreightOptions, cjSellingPriceNgn, getCjProduct, getCjSettings, usdRate, type CjFreightOption } from '@/server/cj';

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
  // CJ's real freight to Nigeria for one unit of the first variant, so staff see the supplier's delivery cost before importing.
  let freight: CjFreightOption[] | null = null;
  let freightError: string | null = null;
  if (product.variants[0]) {
    try { freight = await cjFreightOptions(product.variants[0].vid, settings.fromCountryCode, 'NG'); } catch (e) { freightError = e instanceof Error ? e.message : 'CJ freight quote unavailable.'; }
  }
  const kitchen = await getKitchenSelection();
  const isKitchen = !!product.categoryId && kitchen.categories.some((c) => c.id === product.categoryId);
  const imported = supplier ? await prisma.product.findMany({ where: { supplierId: supplier.id, supplierSku: { in: product.variants.map((v) => v.sku) } }, select: { id: true, supplierSku: true } }) : [];
  return (
    <>
      {back}
      <PageHeader title={product.name} description={`CJ product ${product.sku}${product.category ? ` · ${product.category}` : ''}. Importing creates and publishes a product with the images, weight, size, stock and price.`} />
      {!isKitchen && <div className="mb-4"><Notice tone="warn"><span data-testid="not-kitchen">Not a kitchen utensil:</span> this product is not in one of the chosen kitchen-utensil CJ categories{product.category ? ` (CJ category: ${product.category})` : ''}, so it cannot be imported. <Link className="fk-link" href="/cj/review">Kitchen utensils review</Link> shows the chosen categories.</Notice></div>}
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
      <section className="fk-card mt-6 space-y-2" aria-labelledby="cj-freight" data-testid="cj-freight">
        <h2 id="cj-freight" className="text-lg font-semibold text-flicker-indigo">CJ shipping to Nigeria (1 unit of {product.variants[0]?.key ?? product.variants[0]?.sku ?? 'this product'}, from {settings.fromCountryCode})</h2>
        {freightError ? <Notice tone="warn">{freightError}</Notice> : freight && freight.length === 0 ? (
          <Notice tone="warn"><span data-testid="cj-no-ng">CJdropshipping offers no shipping method to Nigeria for this product from {settings.fromCountryCode}.</span> Customer orders could not be sent to CJ: do not import it, or change the warehouse country in Dispatch settings.</Notice>
        ) : freight && (
          <>
            <ul className="text-sm text-stone-700">
              {freight.slice(0, 5).map((o) => <li key={o.name}>{o.name}: US${o.priceUsd.toFixed(2)}{rate ? ` (≈ ${formatMoney(Math.ceil(o.priceUsd * rate.ngnPer), 'NGN', { whole: true })})` : ''}{o.days ? `, ${o.days} days` : ''}</li>)}
            </ul>
            <p className="text-xs text-stone-500">This is what CJ charges you to ship straight to the customer. It is not added to the product price; customers pay the shop&apos;s own delivery fee from Shipping.</p>
          </>
        )}
      </section>
      {product.description && <section className="fk-card mt-6"><h2 className="mb-2 text-lg font-semibold text-flicker-indigo">CJ description</h2><p className="whitespace-pre-line text-sm text-stone-700">{product.description.slice(0, 3000)}</p></section>}
    </>
  );
}
