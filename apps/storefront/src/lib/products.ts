import { prisma } from './prisma';

export type Currency = 'NGN' | 'USD';

export type StoreProduct = {
  id: string; slug?: string; name: string; category: string; price: number; currency: Currency;
  compareAt?: number; image?: string; imageAlt?: string; tag?: string; description: string;
};

/** 'unavailable' means the catalogue could not be read (database down): show an error, never sample items. */
export type CatalogueResult = { products: StoreProduct[]; source: 'database' | 'unavailable' };

// Customer-safe fields only — never supplier details or exact stock levels.
const listSelect = {
  id: true, slug: true, name: true, shortDescription: true, description: true, priceAmount: true, priceCurrency: true,
  compareAtAmount: true, isFeatured: true, isNewArrival: true,
  category: { select: { name: true } },
  images: { orderBy: { position: 'asc' as const }, take: 1, select: { url: true, alt: true } },
};

type ListRow = {
  id: string; slug: string; name: string; shortDescription: string | null; description: string | null;
  priceAmount: { toString(): string }; priceCurrency: Currency; compareAtAmount: { toString(): string } | null;
  isFeatured: boolean; isNewArrival: boolean; category: { name: string } | null; images: { url: string; alt: string | null }[];
};

function toStoreProduct(p: ListRow): StoreProduct {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category?.name ?? 'FLICKER',
    price: Number(p.priceAmount.toString()),
    currency: p.priceCurrency,
    compareAt: p.compareAtAmount ? Number(p.compareAtAmount.toString()) : undefined,
    image: p.images[0]?.url,
    imageAlt: p.images[0]?.alt ?? p.name,
    tag: p.isNewArrival ? 'New' : p.isFeatured ? 'Featured' : undefined,
    description: p.shortDescription ?? p.description ?? '',
  };
}

/** Active products from the shared database (managed in the Admin Portal). Real products only. */
export async function getStoreProducts(opts: { limit?: number; q?: string; categorySlug?: string; newOnly?: boolean } = {}): Promise<CatalogueResult> {
  try {
    const rows = await prisma.product.findMany({
      where: {
        status: 'ACTIVE',
        ...(opts.newOnly ? { isNewArrival: true } : {}),
        ...(opts.categorySlug ? { category: { slug: opts.categorySlug, isActive: true } } : {}),
        ...(opts.q
          ? { OR: [{ name: { contains: opts.q, mode: 'insensitive' as const } }, { shortDescription: { contains: opts.q, mode: 'insensitive' as const } }, { category: { name: { contains: opts.q, mode: 'insensitive' as const } } }] }
          : {}),
      },
      select: listSelect,
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: opts.limit,
    });
    return { source: 'database', products: rows.map((r) => toStoreProduct(r as ListRow)) };
  } catch (err) {
    console.error('[storefront] catalogue unavailable', err instanceof Error ? err.message : err);
    return { products: [], source: 'unavailable' };
  }
}

/**
 * Active categories that have at least one active product, for the home page. Each uses the image
 * set on the category in the Admin Portal, otherwise the main image of one of its products.
 */
export async function getHomeCategories(limit = 8) {
  try {
    const rows = await prisma.category.findMany({
      where: { isActive: true, products: { some: { status: 'ACTIVE' } } },
      select: {
        id: true, name: true, slug: true, description: true, imageUrl: true,
        products: {
          where: { status: 'ACTIVE', images: { some: {} } },
          orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: { images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } } },
        },
      },
      orderBy: { name: 'asc' },
      take: limit,
    });
    return rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.imageUrl || c.products[0]?.images[0]?.url || null }));
  } catch {
    return [];
  }
}

export async function getActiveCategories() {
  try {
    return await prisma.category.findMany({
      where: { isActive: true, products: { some: { status: 'ACTIVE' } } },
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
    });
  } catch {
    return [];
  }
}

/** One active product for the product page, or null. Includes all images. */
export async function getProductBySlug(slug: string) {
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null;
  try {
    const p = await prisma.product.findFirst({
      where: { slug, status: 'ACTIVE' },
      select: {
        ...listSelect,
        stockQuantity: true, // used ONLY to derive an in-stock flag below; never sent to the browser
        sku: true,
        category: { select: { name: true, slug: true } },
        images: { orderBy: { position: 'asc' }, select: { id: true, url: true, alt: true } },
      },
    });
    if (!p) return null;
    const { stockQuantity, ...rest } = p;
    return {
      ...toStoreProduct({ ...rest, images: rest.images } as ListRow),
      sku: rest.sku,
      longDescription: rest.description ?? '',
      categorySlug: rest.category?.slug,
      images: rest.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt ?? rest.name })),
      inStock: stockQuantity > 0,
    };
  } catch {
    return null;
  }
}

export function formatPrice(amount: number, currency: Currency = 'NGN') {
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
    style: 'currency', currency, maximumFractionDigits: 0,
  }).format(amount);
}
