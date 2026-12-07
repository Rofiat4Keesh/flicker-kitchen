import Link from 'next/link';
import { notFound } from 'next/navigation';
import CategoryForm from '@/components/CategoryForm';
import DeleteButton from '@/components/DeleteButton';
import { PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { getCategory } from '@/server/categories';
import { ServiceError } from '@/server/errors';

export const metadata = { title: 'Edit category' };

export default async function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin('categories:manage');
  const { id } = await params;
  const c = await getCategory(id).catch((e) => {
    if (e instanceof ServiceError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/categories" className="fk-link">← Categories</Link></p>
      <PageHeader title={c.name} description={`${c._count.products} product(s) in this category.`} />
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="fk-card xl:col-span-2"><CategoryForm categoryId={c.id} initial={{ name: c.name, slug: c.slug, description: c.description ?? '', imageUrl: c.imageUrl ?? '', isActive: c.isActive }} /></section>
        <section className="fk-card space-y-3" aria-labelledby="danger">
          <h2 id="danger" className="text-lg font-semibold text-flicker-indigo">Delete category</h2>
          {c._count.products > 0 ? (
            <p className="text-sm text-stone-600">Move its {c._count.products} product(s) to another category before deleting, or untick Active to hide it.</p>
          ) : (
            <DeleteButton path={`/categories/${c.id}`} confirmText={`Delete category “${c.name}”?`} redirectTo="/categories" label="Delete category" />
          )}
        </section>
      </div>
    </>
  );
}
