import { prisma, type Prisma } from '@flicker/db';
import { deleteUpload, saveImage, StorageError } from '@flicker/db/storage';
import { slugify, type ProductInput } from '../lib/validation';
import { syncProductFromVariants } from '@flicker/db/variants';
import { notFound, ServiceError } from './errors';
import { assertUniqueListing } from './variants';

export const PAGE_SIZE = 20;
export const MAX_IMAGES_PER_PRODUCT = 12;

async function assertCategory(categoryId: string | null | undefined) {
  if (!categoryId) return;
  const exists = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!exists) throw new ServiceError(400, 'Please correct the highlighted fields.', { categoryId: ['Category not found.'] });
}

/** Supplier and dispatch location must exist; choosing a supplier also fills the supplier name. */
async function withSupplier(input: ProductInput): Promise<ProductInput> {
  if (input.supplierId) {
    const s = await prisma.supplier.findUnique({ where: { id: input.supplierId }, select: { name: true } });
    if (!s) throw new ServiceError(400, 'Please correct the highlighted fields.', { supplierId: ['Supplier not found.'] });
    input = { ...input, supplierName: s.name };
  }
  if (input.dispatchLocationId && !(await prisma.dispatchLocation.findUnique({ where: { id: input.dispatchLocationId }, select: { id: true } }))) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { dispatchLocationId: ['Dispatch location not found.'] });
  }
  return input;
}

function toData(input: ProductInput) {
  const slug = input.slug || slugify(input.name);
  if (!slug) throw new ServiceError(400, 'Please correct the highlighted fields.', { slug: ['Enter a slug.'] });
  return {
    name: input.name,
    slug,
    shortDescription: input.shortDescription ?? null,
    description: input.description ?? null,
    sku: input.sku ?? null,
    priceAmount: input.priceAmount,
    priceCurrency: input.priceCurrency,
    compareAtAmount: input.compareAtAmount ?? null,
    status: input.status,
    isFeatured: input.isFeatured,
    isNewArrival: input.isNewArrival,
    stockQuantity: input.stockQuantity,
    supplierName: input.supplierName ?? null,
    supplierSku: input.supplierSku ?? null,
    supplierId: input.supplierId,
    dispatchLocationId: input.dispatchLocationId,
    hsCode: input.hsCode,
    originCountry: input.originCountry,
    categoryId: input.categoryId ?? null,
    // undefined leaves the stored value unchanged; null clears it.
    weightKg: input.weightKg,
    lengthCm: input.lengthCm,
    widthCm: input.widthCm,
    heightCm: input.heightCm,
  };
}

export async function listProducts(q: { q?: string | null; status?: 'DRAFT' | 'ACTIVE' | 'ARCHIVED' | null; categoryId?: string | null; page: number }) {
  const where: Prisma.ProductWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.q
      ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q, mode: 'insensitive' } }, { variants: { some: { OR: [{ sku: { contains: q.q, mode: 'insensitive' } }, { supplierSku: { contains: q.q, mode: 'insensitive' } }] } } }] }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: { category: { select: { id: true, name: true } }, images: { orderBy: { position: 'asc' }, take: 1 }, _count: { select: { variants: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (q.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getProduct(id: string) {
  const product = await prisma.product.findUnique({
    where: { id },
    include: { category: true, images: { orderBy: { position: 'asc' } }, _count: { select: { orderItems: true, variants: true } } },
  });
  if (!product) throw notFound('Product');
  return product;
}

export async function createProduct(input: ProductInput) {
  await assertCategory(input.categoryId);
  await assertUniqueListing(prisma, { sku: input.sku, supplierSku: input.supplierSku }, {}, { supplierId: input.supplierId, supplierName: input.supplierName });
  return prisma.product.create({ data: toData(await withSupplier(input)) });
}

/**
 * Saves the product form. For a product with variants, SKU, supplier SKU, price and stock belong to the
 * variants: those fields are left as they are and the price and stock are recalculated from the variants.
 */
export async function updateProduct(id: string, input: ProductInput) {
  await assertCategory(input.categoryId);
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, _count: { select: { variants: true } } } });
  if (!existing) throw notFound('Product');
  const hasVariants = existing._count.variants > 0;
  if (!hasVariants) await assertUniqueListing(prisma, { sku: input.sku, supplierSku: input.supplierSku }, { productId: id }, { supplierId: input.supplierId, supplierName: input.supplierName });
  const data = toData(await withSupplier(input));
  if (!hasVariants) return prisma.product.update({ where: { id }, data });
  const { sku: _s, supplierSku: _ss, priceAmount: _p, compareAtAmount: _c, stockQuantity: _q, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data: rest });
    await syncProductFromVariants(tx, id);
    return tx.product.findUniqueOrThrow({ where: { id } });
  });
}

/** Deletes a product that has never been ordered. Ordered products must be archived to keep order history intact. */
export async function deleteProduct(id: string) {
  const product = await prisma.product.findUnique({ where: { id }, include: { images: true, _count: { select: { orderItems: true } } } });
  if (!product) throw notFound('Product');
  if (product._count.orderItems > 0) {
    throw new ServiceError(409, 'This product appears in existing orders and cannot be deleted. Set its status to Archived instead.');
  }
  await prisma.product.delete({ where: { id } });
  for (const img of product.images) await deleteUpload(img.url).catch((e) => console.error('[products] could not remove file', img.url, e));
}

export async function addProductImages(productId: string, files: { bytes: Uint8Array; alt?: string | null }[]) {
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, _count: { select: { images: true } } } });
  if (!product) throw notFound('Product');
  if (files.length === 0) throw new ServiceError(400, 'Choose at least one image to upload.');
  if (product._count.images + files.length > MAX_IMAGES_PER_PRODUCT) {
    throw new ServiceError(400, `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.`);
  }
  const last = await prisma.productImage.findFirst({ where: { productId }, orderBy: { position: 'desc' }, select: { position: true } });
  let position = (last?.position ?? -1) + 1;
  const created = [];
  for (const file of files) {
    let saved;
    try {
      saved = await saveImage(['products', productId], file.bytes);
    } catch (e) {
      if (e instanceof StorageError) throw new ServiceError(400, e.message);
      throw e;
    }
    try {
      created.push(await prisma.productImage.create({ data: { productId, url: saved.url, alt: file.alt || product.name, position: position++ } }));
    } catch (e) {
      await deleteUpload(saved.url).catch(() => undefined);
      throw e;
    }
  }
  return created;
}

export async function reorderProductImages(productId: string, imageIds: string[]) {
  const images = await prisma.productImage.findMany({ where: { productId }, select: { id: true } });
  const current = new Set(images.map((i) => i.id));
  if (imageIds.length !== current.size || new Set(imageIds).size !== imageIds.length || !imageIds.every((id) => current.has(id))) {
    throw new ServiceError(400, 'The image order must list every image of this product exactly once.');
  }
  await prisma.$transaction(imageIds.map((id, position) => prisma.productImage.update({ where: { id }, data: { position } })));
  return prisma.productImage.findMany({ where: { productId }, orderBy: { position: 'asc' } });
}

export async function updateProductImage(productId: string, imageId: string, alt: string | null | undefined) {
  const image = await prisma.productImage.findFirst({ where: { id: imageId, productId } });
  if (!image) throw notFound('Image');
  return prisma.productImage.update({ where: { id: imageId }, data: { alt: alt ?? null } });
}

export async function deleteProductImage(productId: string, imageId: string) {
  const image = await prisma.productImage.findFirst({ where: { id: imageId, productId } });
  if (!image) throw notFound('Image');
  await prisma.productImage.delete({ where: { id: imageId } });
  await deleteUpload(image.url).catch((e) => console.error('[products] could not remove file', image.url, e));
}

/**
 * Replaces the file of an existing image, keeping its position and alt text. The new file is saved
 * under a new name (nothing is overwritten); the old file is removed only after the database is updated.
 */
export async function replaceProductImage(productId: string, imageId: string, bytes: Uint8Array) {
  const image = await prisma.productImage.findFirst({ where: { id: imageId, productId } });
  if (!image) throw notFound('Image');
  let saved;
  try {
    saved = await saveImage(['products', productId], bytes);
  } catch (e) {
    if (e instanceof StorageError) throw new ServiceError(400, e.message);
    throw e;
  }
  let updated;
  try {
    updated = await prisma.productImage.update({ where: { id: imageId }, data: { url: saved.url } });
  } catch (e) {
    await deleteUpload(saved.url).catch(() => undefined);
    throw e;
  }
  await deleteUpload(image.url).catch((e) => console.error('[products] could not remove replaced file', image.url, e));
  return updated;
}

/** Publishes (Active), hides (Draft) or archives a product without changing anything else. */
export async function setProductStatus(id: string, status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED') {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, name: true, status: true } });
  if (!existing) throw notFound('Product');
  const product = await prisma.product.update({ where: { id }, data: { status }, select: { id: true, name: true, slug: true, status: true } });
  return { product, previous: existing.status };
}
