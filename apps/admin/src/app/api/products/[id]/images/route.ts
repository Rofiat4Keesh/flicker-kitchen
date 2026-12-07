import { NextResponse } from 'next/server';
import { getMaxUploadBytes } from '@flicker/db/storage';
import { jsonError, readJson, withAdmin } from '@/lib/api';
import { imageReorderInput } from '@/lib/validation';
import { addProductImages, MAX_IMAGES_PER_PRODUCT, reorderProductImages } from '@/server/products';
import { ServiceError } from '@/server/errors';

type P = { id: string };

/** Upload one or more images (multipart/form-data, field "files", optional "alt"). */
export const POST = withAdmin<P>('products:manage', async ({ req, params }) => {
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
  return NextResponse.json({ data: await addProductImages(params.id, files) }, { status: 201 });
});

/** Reorder: { imageIds: [...] } listing every image of the product in the new order. */
export const PATCH = withAdmin<P>('products:manage', async ({ req, params }) => {
  const { imageIds } = imageReorderInput.parse(await readJson(req));
  return NextResponse.json({ data: await reorderProductImages(params.id, imageIds) });
});
