import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { imageUpdateInput } from '@/lib/validation';
import { deleteProductImage, updateProductImage } from '@/server/products';

type P = { id: string; imageId: string };

export const PATCH = withAdmin<P>('products:manage', async ({ req, params }) => {
  const { alt } = imageUpdateInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateProductImage(params.id, params.imageId, alt) });
});

export const DELETE = withAdmin<P>('products:manage', async ({ params }) => {
  await deleteProductImage(params.id, params.imageId);
  return NextResponse.json({ data: { deleted: true } });
});
