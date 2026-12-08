import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { categoryInput } from '@/lib/validation';
import { deleteCategory, getCategory, updateCategory } from '@/server/categories';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';

type P = { id: string };

export const GET = withAdmin<P>('categories:manage', async ({ params }) => NextResponse.json({ data: await getCategory(params.id) }));

export const PATCH = withAdmin<P>('categories:manage', async ({ req, params, admin }) => {
  const input = categoryInput.parse(await readJson(req));
  const category = await updateCategory(params.id, input);
  await recordAudit(prisma, admin, { action: 'category.update', entityType: 'Category', entityId: category.id, summary: `Updated category "${category.name}" (${category.isActive ? 'active' : 'inactive'}).` });
  return NextResponse.json({ data: category });
});

export const DELETE = withAdmin<P>('categories:manage', async ({ params, admin }) => {
  const existing = await getCategory(params.id);
  await deleteCategory(params.id);
  await recordAudit(prisma, admin, { action: 'category.delete', entityType: 'Category', entityId: params.id, summary: `Deleted empty category "${existing.name}".` });
  return NextResponse.json({ data: { deleted: true } });
});
