import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { categoryInput } from '@/lib/validation';
import { createCategory, listCategories } from '@/server/categories';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';

export const GET = withAdmin('categories:manage', async () => NextResponse.json({ data: await listCategories() }));

export const POST = withAdmin('categories:manage', async ({ req, admin }) => {
  const input = categoryInput.parse(await readJson(req));
  const category = await createCategory(input);
  await recordAudit(prisma, admin, { action: 'category.create', entityType: 'Category', entityId: category.id, summary: `Created category "${category.name}" (${category.isActive ? 'active' : 'inactive'}).` });
  return NextResponse.json({ data: category }, { status: 201 });
});
