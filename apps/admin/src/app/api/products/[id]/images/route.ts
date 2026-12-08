import { NextResponse } from 'next/server';
import { getMaxUploadBytes } from '@flicker/db/storage';
import { jsonError, readJson, withAdmin } from '@/lib/api';
import { imageReorderInput } from '@/lib/validation';
import { addProductImages, MAX_IMAGES_PER_PRODUCT, reorderProductImages } from '@/server/products';
import { ServiceError } from '@/server/errors';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';

type P = { id: string };

/** Upload one or more images (multipart/form-data, field "files", optional "alt"). */
export const POST = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const max = getMaxUploadBytes();
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > max * MAX_IMAGES_PER_PRODUCT + 64 * 1024) return jsonError(413, 'Upload is too large.');
  if (!(req.headers.get('content-type') ?? '').includes('multipart/form-data')) throw new ServiceError(415, 'Expected multipart/form-data.');
  const form = await req.formData();
  const alt = typeof form.get('alt') === 'string' ? String(form.get('alt')).trim().slice(0, 300) : null;
  const entries = [...form.getAll('files'), ...form.getAll('file')].filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f);
  for (const f of entries) {
    if (f.size > max) throw new ServiceError(400, `"${f.name}" is larger than ${Math.round(max / 1024 / 1024)} MB.`);
  }
  const files = await Promise.all(entries.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), alt })));
  const added = await addProductImages(params.id, files);
  await recordAudit(prisma, admin, { action: 'product.imageAdd', entityType: 'Product', entityId: params.id, summary: `Uploaded ${files.length} image${files.length === 1 ? '' : 's'}.` });
  return NextResponse.json({ data: added }, { status: 201 });
});

/** Reorder: { imageIds: [...] } listing every image of the product in the new order. */
export const PATCH = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const { imageIds } = imageReorderInput.parse(await readJson(req));
  const data = await reorderProductImages(params.id, imageIds);
  await recordAudit(prisma, admin, { action: 'product.imageReorder', entityType: 'Product', entityId: params.id, summary: 'Changed the image order (main image is first).' });
  return NextResponse.json({ data });
});
