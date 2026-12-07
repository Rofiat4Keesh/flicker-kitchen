import Link from 'next/link';
import CategoryForm from '@/components/CategoryForm';
import { Badge, EmptyState, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { listCategories } from '@/server/categories';

export const metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  await requireAdmin('categories:manage');
  const categories = await listCategories();
  return (
    <>
      <PageHeader title="Categories" description="Group products for browsing in the shop." />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          {categories.length === 0 ? (
            <EmptyState title="No categories yet">Add one using the form.</EmptyState>
          ) : (
            <TableWrap caption="Categories">
              <thead><tr><th scope="col">Name</th><th scope="col">Slug</th><th scope="col" className="text-right">Products</th><th scope="col">Status</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td><Link className="fk-link" href={`/categories/${c.id}`}>{c.name}</Link></td>
                    <td className="text-stone-600">{c.slug}</td>
                    <td className="text-right tabular-nums"><Link className="fk-link" href={`/products?categoryId=${c.id}`}>{c._count.products}</Link></td>
                    <td><Badge value={c.isActive ? 'ACTIVE' : 'ARCHIVED'} label={c.isActive ? 'Active' : 'Inactive'} /></td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </div>
        <section className="fk-card xl:col-span-2" aria-labelledby="new-cat">
          <h2 id="new-cat" className="mb-4 text-lg font-semibold text-flicker-indigo">Add category</h2>
          <CategoryForm />
        </section>
      </div>
    </>
  );
}
