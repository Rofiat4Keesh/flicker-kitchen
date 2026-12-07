import Link from 'next/link';
import ProductForm, { emptyProduct } from '@/components/ProductForm';
import { PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { listCategories } from '@/server/categories';

export const metadata = { title: 'Add product' };

export default async function NewProductPage() {
  await requireAdmin('products:manage');
  const categories = await listCategories();
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/products" className="fk-link">← Products</Link></p>
      <PageHeader title="Add product" description="Save the product first, then add images." />
      <ProductForm initial={emptyProduct} categories={categories} />
    </>
  );
}
