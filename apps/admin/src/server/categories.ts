import { prisma } from '@flicker/db';
import type { z } from 'zod';
import { slugify, type categoryInput } from '../lib/validation';
import { notFound, ServiceError } from './errors';

type CategoryInput = z.infer<typeof categoryInput>;

function toData(input: CategoryInput) {
  const slug = input.slug || slugify(input.name);
  if (!slug) throw new ServiceError(400, 'Please correct the highlighted fields.', { slug: ['Enter a slug.'] });
  return { name: input.name, slug, description: input.description ?? null, imageUrl: input.imageUrl ?? null, isActive: input.isActive };
}

export function listCategories() {
  return prisma.category.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: true } } } });
}

export async function getCategory(id: string) {
  const category = await prisma.category.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
  if (!category) throw notFound('Category');
  return category;
}

export function createCategory(input: CategoryInput) {
  return prisma.category.create({ data: toData(input) });
}

export async function updateCategory(id: string, input: CategoryInput) {
  await getCategory(id);
  return prisma.category.update({ where: { id }, data: toData(input) });
}

/** Only empty categories can be deleted, so products are never silently un-categorised. */
export async function deleteCategory(id: string) {
  const category = await getCategory(id);
  if (category._count.products > 0) {
    throw new ServiceError(409, `This category still has ${category._count.products} product(s). Move them to another category or deactivate the category instead.`);
  }
  await prisma.category.delete({ where: { id } });
}
