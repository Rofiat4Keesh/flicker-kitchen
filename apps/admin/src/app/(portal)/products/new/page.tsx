import Link from 'next/link';
import ProductForm, { emptyProduct } from '@/components/ProductForm';
import { PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { listCategories } from '@/server/categories';
import { productSupplierOptions } from '@/server/suppliers';

export const metadata = { title: 'Add product' };

export default async function NewProductPage() {
  await requireAdmin('products:manage');
  const [categories, supplierOptions] = await Promise.all([listCategories(), productSupplierOptions()]);
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/products" className="fk-link">← Products</Link></p>
      <PageHeader title="Add product" description="Enter the details, price, category and stock, and optionally add images. Set the status to Active to publish it in the shop." />
      <ProductForm initial={emptyProduct} categories={categories} supplierOptions={supplierOptions} />
    </>
  );
}
