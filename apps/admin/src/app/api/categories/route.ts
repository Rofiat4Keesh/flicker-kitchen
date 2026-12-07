import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { categoryInput } from '@/lib/validation';
import { createCategory, listCategories } from '@/server/categories';

export const GET = withAdmin('categories:manage', async () => NextResponse.json({ data: await listCategories() }));

export const POST = withAdmin('categories:manage', async ({ req }) => {
  const input = categoryInput.parse(await readJson(req));
  return NextResponse.json({ data: await createCategory(input) }, { status: 201 });
});
