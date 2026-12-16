/**
 * Product variants in the Admin Portal: turning variants on for a product, adding, editing and removing
 * variants, and renaming options. Every change keeps the product's own price and stock in step with its
 * variants (syncProductFromVariants) and is audited.
 *
 * Duplicate listings are refused: a SKU, supplier SKU or supplier variant id (CJ vid) can belong to one
 * listing only (a product without variants, or one variant), so the same supplier item is never sold twice.
 */
import { prisma, type Prisma } from '@flicker/db';
import { cleanOptionName, MAX_VARIANTS_PER_PRODUCT, optionKeyOf, optionProblem, parseOptions, syncProductFromVariants, variantDescription, type VariantOptions } from '@flicker/db/variants';
import type { VariantInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';

type Tx = Prisma.TransactionClient;

const fieldError = (field: string, message: string) => new ServiceError(409, message, { [field]: [message] });

/**
 * Refuses a SKU or supplier mapping that another listing already uses. Archived listings that were grouped
 * into a product (mergedIntoId) are ignored: their mapping lives on in the variant made from them.
 */
export async function assertUniqueListing(db: Tx | typeof prisma, v: { sku?: string | null; supplierSku?: string | null; supplierVariantId?: string | null }, self: { productId?: string; variantId?: string }, supplier?: { supplierId?: string | null; supplierName?: string | null }) {
  const liveProduct = (extra: Prisma.ProductWhereInput): Prisma.ProductWhereInput => ({ ...extra, ...(self.productId ? { id: { not: self.productId } } : {}), mergedIntoId: null, status: { not: 'ARCHIVED' } });
  const otherVariant = (extra: Prisma.ProductVariantWhereInput): Prisma.ProductVariantWhereInput => ({ ...extra, ...(self.variantId ? { id: { not: self.variantId } } : {}) });
  if (v.sku) {
    const pv = await db.productVariant.findFirst({ where: otherVariant({ sku: { equals: v.sku, mode: 'insensitive' } }), select: { product: { select: { name: true } } } });
    if (pv) throw fieldError('sku', `SKU ${v.sku} is already used by a variant of "${pv.product.name}".`);
    const p = await db.product.findFirst({ where: { sku: { equals: v.sku, mode: 'insensitive' }, ...(self.productId ? { id: { not: self.productId } } : {}) }, select: { name: true } });
    if (p) throw fieldError('sku', `SKU ${v.sku} is already used by "${p.name}".`);
  }
  if (v.supplierVariantId) {
    const pv = await db.productVariant.findFirst({ where: otherVariant({ supplierVariantId: v.supplierVariantId }), select: { product: { select: { name: true } } } });
    if (pv) throw fieldError('supplierVariantId', `This supplier variant is already listed as a variant of "${pv.product.name}".`);
    const p = await db.product.findFirst({ where: liveProduct({ supplierVariantId: v.supplierVariantId }), select: { name: true } });
    if (p) throw fieldError('supplierVariantId', `This supplier variant is already listed as "${p.name}". Group the listings instead (Products → Variant suggestions).`);
  }
  // A supplier SKU identifies an item only within its own supplier: two suppliers may use the same code.
  if (v.supplierSku && self.productId && !supplier) {
    supplier = (await db.product.findUnique({ where: { id: self.productId }, select: { supplierId: true, supplierName: true } })) ?? undefined;
  }
  const sameSupplier: Prisma.ProductWhereInput[] = [
    ...(supplier?.supplierId ? [{ supplierId: supplier.supplierId }] : []),
    ...(supplier?.supplierName?.trim() ? [{ supplierName: { equals: supplier.supplierName.trim(), mode: 'insensitive' as const } }] : []),
  ];
  if (v.supplierSku && sameSupplier.length) {
    const pv = await db.productVariant.findFirst({ where: otherVariant({ supplierSku: { equals: v.supplierSku, mode: 'insensitive' }, product: { OR: sameSupplier } }), select: { product: { select: { name: true } } } });
    if (pv) throw fieldError('supplierSku', `Supplier SKU ${v.supplierSku} is already listed as a variant of "${pv.product.name}".`);
    const p = await db.product.findFirst({ where: liveProduct({ supplierSku: { equals: v.supplierSku, mode: 'insensitive' }, OR: sameSupplier }), select: { name: true } });
    if (p) throw fieldError('supplierSku', `Supplier SKU ${v.supplierSku} is already listed as "${p.name}". Group the listings instead (Products → Variant suggestions).`);
  }
}

function cleanNames(names: string[]): string[] {
  const out = names.map(cleanOptionName).filter(Boolean);
  if (new Set(out.map((n) => n.toLowerCase())).size !== out.length) throw new ServiceError(400, 'Each option needs a different name.', { optionNames: ['Each option needs a different name.'] });
  return out;
}

function cleanValues(names: string[], options: Record<string, string>): VariantOptions {
  // Values may be keyed by the name as typed ("color") or as stored ("Colour").
  const byName = new Map(Object.entries(options ?? {}).map(([k, v]) => [cleanOptionName(k).toLowerCase(), v]));
  const o = parseOptions(Object.fromEntries(names.map((n) => [n, options?.[n] ?? byName.get(n.toLowerCase()) ?? ''])), names);
  const problem = optionProblem(names, o);
  if (problem) throw new ServiceError(400, problem, { options: [problem] });
  return o;
}

async function loadProduct(tx: Tx, productId: string) {
  const p = await tx.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, sku: true, optionNames: true, priceAmount: true, compareAtAmount: true, stockQuantity: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true, supplierSku: true, supplierVariantId: true, images: { orderBy: { position: 'asc' }, take: 1, select: { id: true } }, _count: { select: { variants: true } } },
  });
  if (!p) throw notFound('Product');
  return p;
}

async function assertImage(tx: Tx, productId: string, imageId: string | null | undefined) {
  if (imageId && !(await tx.productImage.findFirst({ where: { id: imageId, productId }, select: { id: true } }))) throw new ServiceError(400, 'Choose one of this product’s photos.', { imageId: ['Choose one of this product’s photos.'] });
}

export async function listVariants(productId: string) {
  const p = await prisma.product.findUnique({ where: { id: productId }, select: { optionNames: true } });
  if (!p) throw notFound('Product');
  const variants = await prisma.productVariant.findMany({ where: { productId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], include: { image: { select: { id: true, url: true } }, _count: { select: { orderItems: true } } } });
  return { optionNames: p.optionNames, variants: variants.map((v) => ({ ...v, options: parseOptions(v.options, p.optionNames) })) };
}

/**
 * Sets a product's option names. Without variants, the product itself becomes the first variant (its SKU,
 * CJ mapping, price, stock, weight and photo move to the variant unchanged). With variants, options are
 * renamed in place; a new option gets the value "Standard" on existing variants; a removed option is
 * dropped only if every remaining combination stays different.
 */
export async function setOptionNames(productId: string, names: string[], firstOptions: Record<string, string> | undefined, actor: AuditActor) {
  const optionNames = cleanNames(names);
  return prisma.$transaction(async (tx) => {
    const p = await loadProduct(tx, productId);
    if (p._count.variants === 0) {
      const options = cleanValues(optionNames, firstOptions ?? {});
      await tx.product.update({ where: { id: productId }, data: { optionNames, sku: null, supplierSku: null, supplierVariantId: null } });
      const v = await tx.productVariant.create({
        data: {
          productId, options, optionKey: optionKeyOf(optionNames, options), sku: p.sku, priceAmount: p.priceAmount, compareAtAmount: p.compareAtAmount, stockQuantity: p.stockQuantity,
          weightKg: p.weightKg, lengthCm: p.lengthCm, widthCm: p.widthCm, heightCm: p.heightCm, imageId: p.images[0]?.id ?? null,
          supplierSku: p.supplierSku, supplierVariantId: p.supplierVariantId, position: 0,
        },
      });
      await recordAudit(tx, actor, { action: 'product.variants.enable', entityType: 'Product', entityId: productId, summary: `Turned on options (${optionNames.join(', ')}) for "${p.name}": the product became its first variant (${variantDescription(optionNames, options)}${p.sku ? `, SKU ${p.sku}` : ''}${p.supplierSku ? `, supplier SKU ${p.supplierSku}` : ''}).` });
      await syncProductFromVariants(tx, productId);
      return { optionNames, created: v.id };
    }
    const old = p.optionNames;
    const variants = await tx.productVariant.findMany({ where: { productId }, select: { id: true, options: true } });
    const next = variants.map((v) => {
      const prev = parseOptions(v.options, old);
      const options: VariantOptions = {};
      optionNames.forEach((n, i) => { options[n] = (i < old.length ? prev[old[i]] : '') || 'Standard'; });
      return { id: v.id, options, key: optionKeyOf(optionNames, options) };
    });
    if (new Set(next.map((n) => n.key)).size !== next.length) throw new ServiceError(409, 'Removing that option would leave two variants with the same options. Remove or change those variants first.');
    // Two passes so the unique (product, optionKey) index never sees a temporary clash.
    for (const n of next) await tx.productVariant.update({ where: { id: n.id }, data: { optionKey: `~${n.id}` } });
    for (const n of next) await tx.productVariant.update({ where: { id: n.id }, data: { options: n.options, optionKey: n.key } });
    await tx.product.update({ where: { id: productId }, data: { optionNames } });
    await recordAudit(tx, actor, { action: 'product.variants.options', entityType: 'Product', entityId: productId, summary: `Options of "${p.name}": ${old.join(', ') || 'none'} → ${optionNames.join(', ')}.` });
    return { optionNames };
  });
}

function variantData(input: VariantInput) {
  return {
    sku: input.sku ?? null,
    priceAmount: input.priceAmount,
    compareAtAmount: input.compareAtAmount ?? null,
    weightKg: input.weightKg, lengthCm: input.lengthCm, widthCm: input.widthCm, heightCm: input.heightCm,
    imageId: input.imageId ?? null,
    supplierSku: input.supplierSku ?? null,
    supplierVariantId: input.supplierVariantId ?? null,
    isActive: input.isActive,
  };
}

export async function createVariant(productId: string, input: VariantInput, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const p = await loadProduct(tx, productId);
    if (!p.optionNames.length || p._count.variants === 0) throw new ServiceError(409, 'Turn on options for this product first (name its options, e.g. Colour or Size).');
    if (p._count.variants >= MAX_VARIANTS_PER_PRODUCT) throw new ServiceError(409, `A product can have at most ${MAX_VARIANTS_PER_PRODUCT} variants.`);
    const options = cleanValues(p.optionNames, input.options);
    const optionKey = optionKeyOf(p.optionNames, options);
    if (await tx.productVariant.findFirst({ where: { productId, optionKey }, select: { id: true } })) throw new ServiceError(409, `There is already a variant ${variantDescription(p.optionNames, options)}.`, { options: ['This combination already exists.'] });
    await assertImage(tx, productId, input.imageId);
    await assertUniqueListing(tx, input, { productId });
    const last = await tx.productVariant.findFirst({ where: { productId }, orderBy: { position: 'desc' }, select: { position: true } });
    const v = await tx.productVariant.create({ data: { productId, options, optionKey, stockQuantity: input.stockQuantity, position: (last?.position ?? -1) + 1, ...variantData(input) } });
    if (v.stockQuantity > 0) await tx.stockMovement.create({ data: { productId, variantId: v.id, change: v.stockQuantity, quantityAfter: v.stockQuantity, reason: 'ADMIN_SET', note: 'New variant', adminUserId: actor.id } });
    await syncProductFromVariants(tx, productId);
    await recordAudit(tx, actor, { action: 'product.variant.create', entityType: 'Product', entityId: productId, summary: `Added variant ${variantDescription(p.optionNames, options)} to "${p.name}" (₦${Number(input.priceAmount).toLocaleString('en-NG')}, stock ${v.stockQuantity}${v.sku ? `, SKU ${v.sku}` : ''}${v.supplierSku ? `, supplier SKU ${v.supplierSku}` : ''}).` });
    return v;
  });
}

export async function updateVariant(productId: string, variantId: string, input: VariantInput, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const p = await loadProduct(tx, productId);
    const current = await tx.productVariant.findFirst({ where: { id: variantId, productId } });
    if (!current) throw notFound('Variant');
    const options = cleanValues(p.optionNames, input.options);
    const optionKey = optionKeyOf(p.optionNames, options);
    if (await tx.productVariant.findFirst({ where: { productId, optionKey, id: { not: variantId } }, select: { id: true } })) throw new ServiceError(409, `There is already a variant ${variantDescription(p.optionNames, options)}.`, { options: ['This combination already exists.'] });
    await assertImage(tx, productId, input.imageId);
    await assertUniqueListing(tx, input, { productId, variantId });
    const v = await tx.productVariant.update({ where: { id: variantId }, data: { options, optionKey, stockQuantity: input.stockQuantity, ...variantData(input) } });
    if (v.stockQuantity !== current.stockQuantity) {
      await tx.stockMovement.create({ data: { productId, variantId, change: v.stockQuantity - current.stockQuantity, quantityAfter: v.stockQuantity, reason: 'ADMIN_SET', note: 'Variant edited', adminUserId: actor.id } });
    }
    await syncProductFromVariants(tx, productId);
    const changes = [
      Number(current.priceAmount) !== Number(v.priceAmount) ? `price ₦${Number(current.priceAmount).toLocaleString('en-NG')} → ₦${Number(v.priceAmount).toLocaleString('en-NG')}` : null,
      current.stockQuantity !== v.stockQuantity ? `stock ${current.stockQuantity} → ${v.stockQuantity}` : null,
      current.isActive !== v.isActive ? (v.isActive ? 'shown in the shop' : 'hidden from the shop') : null,
      current.supplierSku !== v.supplierSku ? `supplier SKU ${current.supplierSku ?? 'none'} → ${v.supplierSku ?? 'none'}` : null,
      current.sku !== v.sku ? `SKU ${current.sku ?? 'none'} → ${v.sku ?? 'none'}` : null,
    ].filter(Boolean);
    await recordAudit(tx, actor, { action: 'product.variant.update', entityType: 'Product', entityId: productId, summary: `Updated variant ${variantDescription(p.optionNames, options)} of "${p.name}"${changes.length ? `: ${changes.join('; ')}` : ''}.` });
    return v;
  });
}

/**
 * Removes a variant. One that appears in orders is hidden instead (order history keeps it). Removing the
 * last variant turns options off: its SKU, supplier mapping, price, stock and weight go back to the product.
 */
export async function deleteVariant(productId: string, variantId: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const p = await loadProduct(tx, productId);
    const v = await tx.productVariant.findFirst({ where: { id: variantId, productId }, include: { _count: { select: { orderItems: true } } } });
    if (!v) throw notFound('Variant');
    const label = variantDescription(p.optionNames, parseOptions(v.options, p.optionNames));
    if (v._count.orderItems > 0) {
      await tx.productVariant.update({ where: { id: variantId }, data: { isActive: false } });
      await syncProductFromVariants(tx, productId);
      await recordAudit(tx, actor, { action: 'product.variant.hide', entityType: 'Product', entityId: productId, summary: `Hid variant ${label} of "${p.name}" (it appears in orders, so it is kept).` });
      return { deleted: false, hidden: true };
    }
    if (p._count.variants === 1) {
      await tx.productVariant.delete({ where: { id: variantId } });
      await tx.product.update({ where: { id: productId }, data: { optionNames: [], sku: v.sku, supplierSku: v.supplierSku, supplierVariantId: v.supplierVariantId, priceAmount: v.priceAmount, compareAtAmount: v.compareAtAmount, stockQuantity: v.stockQuantity, weightKg: v.weightKg, lengthCm: v.lengthCm, widthCm: v.widthCm, heightCm: v.heightCm } });
      await recordAudit(tx, actor, { action: 'product.variants.disable', entityType: 'Product', entityId: productId, summary: `Turned off options for "${p.name}": its last variant (${label}) became the product again.` });
      return { deleted: true, hidden: false, optionsOff: true };
    }
    await tx.productVariant.delete({ where: { id: variantId } });
    if (v.stockQuantity > 0) await tx.stockMovement.create({ data: { productId, change: -v.stockQuantity, quantityAfter: 0, reason: 'ADMIN_SET', note: `Variant ${label} removed`, adminUserId: actor.id } });
    await syncProductFromVariants(tx, productId);
    await recordAudit(tx, actor, { action: 'product.variant.delete', entityType: 'Product', entityId: productId, summary: `Removed variant ${label} from "${p.name}".` });
    return { deleted: true, hidden: false };
  });
}
