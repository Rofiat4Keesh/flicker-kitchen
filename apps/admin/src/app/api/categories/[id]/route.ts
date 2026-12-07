import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { categoryInput } from '@/lib/validation';
import { deleteCategory, getCategory, updateCategory } from '@/server/categories';

type P = { id: string };

export const GET = withAdmin<P>('categories:manage', async ({ params }) => NextResponse.json({ data: await getCategory(params.id) }));

export const PATCH = withAdmin<P>('categories:manage', async ({ req, params }) => {
  const input = categoryInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateCategory(params.id, input) });
});

export const DELETE = withAdmin<P>('categories:manage', async ({ params }) => {
  await deleteCategory(params.id);
  return NextResponse.json({ data: { deleted: true } });
});
