import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMaxUploadBytes } from '@flicker/db/storage';
import DeleteButton from '@/components/DeleteButton';
import ImageManager from '@/components/ImageManager';
import ProductForm from '@/components/ProductForm';
import VariantManager from '@/components/VariantManager';
import { Badge, Notice, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { listCategories } from '@/server/categories';
import { productSupplierOptions } from '@/server/suppliers';
import { ServiceError } from '@/server/errors';
import { getProduct, MAX_IMAGES_PER_PRODUCT } from '@/server/products';
import { listVariants } from '@/server/variants';

export const metadata = { title: 'Edit product' };

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; imageError?: string }> }) {
  await requireAdmin('products:manage');
  const { id } = await params;
  const { created, imageError } = await searchParams;
  const product = await getProduct(id).catch((e) => {
    if (e instanceof ServiceError && e.status === 404) notFound();
    throw e;
  });
  const [categories, supplierOptions, pv] = await Promise.all([listCategories(), productSupplierOptions(), listVariants(product.id)]);
  const str = (d: { toString(): string } | null) => (d == null ? '' : d.toString());
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/products" className="fk-link">← Products</Link></p>
      <PageHeader
        title={product.name}
        description={`Last updated ${formatDate(product.updatedAt)}`}
        actions={<Badge value={product.status} />}
      />
      {created && <div className="mb-4"><Notice>Product created.{product.status === 'ACTIVE' ? ' It is published in the shop.' : ' It is not in the shop until its status is Active.'}</Notice></div>}
      {imageError && <div className="mb-4"><Notice tone="warn">Some images could not be uploaded: {imageError.slice(0, 300)} Add them again below.</Notice></div>}
      {product.status === 'ACTIVE' && (
        <p className="mb-4 text-sm">
          {/* A plain link: the shop is a separate app on the same site, outside the /admin base path. */}
          <a href={`/products/${product.slug}`} target="_blank" rel="noopener noreferrer" className="fk-link">View in shop ↗</a>
        </p>
      )}
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]">
        <ProductForm
          productId={product.id}
          categories={categories}
          supplierOptions={supplierOptions}
          hasVariants={pv.variants.length > 0}
          initial={{
            supplierId: product.supplierId ?? '',
            dispatchLocationId: product.dispatchLocationId ?? '',
            hsCode: product.hsCode ?? '',
            originCountry: product.originCountry ?? '',
            name: product.name,
            slug: product.slug,
            shortDescription: product.shortDescription ?? '',
            description: product.description ?? '',
            sku: product.sku ?? '',
            priceAmount: product.priceAmount.toString(),
            priceCurrency: product.priceCurrency,
            compareAtAmount: product.compareAtAmount?.toString() ?? '',
            status: product.status,
            isFeatured: product.isFeatured,
            isNewArrival: product.isNewArrival,
            stockQuantity: String(product.stockQuantity),
            supplierName: product.supplierName ?? '',
            supplierSku: product.supplierSku ?? '',
            categoryId: product.categoryId ?? '',
            weightKg: product.weightKg?.toString() ?? '',
            lengthCm: product.lengthCm?.toString() ?? '',
            widthCm: product.widthCm?.toString() ?? '',
            heightCm: product.heightCm?.toString() ?? '',
          }}
        />
        <div className="space-y-6">
          <ImageManager
            productId={product.id}
            images={product.images.map(({ id, url, alt, position }) => ({ id, url, alt, position }))}
            maxImages={MAX_IMAGES_PER_PRODUCT}
            maxMb={Math.round(getMaxUploadBytes() / 1024 / 1024)}
          />
          <section className="fk-card space-y-3" aria-labelledby="danger">
            <h2 id="danger" className="text-lg font-semibold text-flicker-indigo">Delete product</h2>
            {product._count.orderItems > 0 ? (
              <p className="text-sm text-stone-600">This product appears in {product._count.orderItems} order line(s), so it cannot be deleted. Set its status to Archived to hide it from the shop.</p>
            ) : (
              <>
                <p className="text-sm text-stone-600">Permanently removes the product and its images. This cannot be undone.</p>
                <DeleteButton path={`/products/${product.id}`} confirmText={`Delete “${product.name}” permanently?`} redirectTo="/products" label="Delete product" />
              </>
            )}
          </section>
        </div>
      </div>
      <div className="mt-6">
      <VariantManager
        key={pv.variants.map((v) => `${v.id}:${v.updatedAt.getTime()}`).join(',') + pv.optionNames.join('|')}
        productId={product.id}
        currency={product.priceCurrency}
        optionNames={pv.optionNames}
        images={product.images.map(({ id, url }) => ({ id, url }))}
        variants={pv.variants.map((v) => ({
          id: v.id, options: v.options, sku: v.sku ?? '', priceAmount: str(v.priceAmount), compareAtAmount: str(v.compareAtAmount), stockQuantity: String(v.stockQuantity),
          weightKg: str(v.weightKg), lengthCm: str(v.lengthCm), widthCm: str(v.widthCm), heightCm: str(v.heightCm), imageId: v.imageId ?? '',
          supplierSku: v.supplierSku ?? '', supplierVariantId: v.supplierVariantId ?? '', isActive: v.isActive, orderCount: v._count.orderItems,
        }))}
      />
      </div>
    </>
  );
}
