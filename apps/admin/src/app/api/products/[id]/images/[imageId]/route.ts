import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { imageUpdateInput } from '@/lib/validation';
import { getMaxUploadBytes } from '@flicker/db/storage';
import { deleteProductImage, replaceProductImage, updateProductImage } from '@/server/products';
import { ServiceError } from '@/server/errors';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';

type P = { id: string; imageId: string };

export const PATCH = withAdmin<P>('products:manage', async ({ req, params }) => {
  const { alt } = imageUpdateInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateProductImage(params.id, params.imageId, alt) });
});

export const DELETE = withAdmin<P>('products:manage', async ({ params, admin }) => {
  await deleteProductImage(params.id, params.imageId);
  await recordAudit(prisma, admin, { action: 'product.imageDelete', entityType: 'Product', entityId: params.id, summary: 'Deleted a product image.' });
  return NextResponse.json({ data: { deleted: true } });
});

/** Replace the image file (multipart/form-data, field "file"); position and alt text are kept. */
export const PUT = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const max = getMaxUploadBytes();
  if (Number(req.headers.get('content-length') ?? 0) > max + 64 * 1024) throw new ServiceError(413, 'Upload is too large.');
  if (!(req.headers.get('content-type') ?? '').includes('multipart/form-data')) throw new ServiceError(415, 'Expected multipart/form-data.');
  const form = await req.formData();
  const file = [form.get('file'), form.get('files')].find((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f);
  if (!file) throw new ServiceError(400, 'Choose an image to upload.');
  if (file.size > max) throw new ServiceError(400, `"${file.name}" is larger than ${Math.round(max / 1024 / 1024)} MB.`);
  const updated = await replaceProductImage(params.id, params.imageId, new Uint8Array(await file.arrayBuffer()));
  await recordAudit(prisma, admin, { action: 'product.imageReplace', entityType: 'Product', entityId: params.id, summary: 'Replaced a product image.' });
  return NextResponse.json({ data: updated });
});
