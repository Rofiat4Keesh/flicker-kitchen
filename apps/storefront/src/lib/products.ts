import { formatCurrency, type CurrencyCode } from '@flicker/db/currency';
import { prisma } from './prisma';

export type Currency = CurrencyCode;

export type StoreProduct = {
  id: string; slug?: string; name: string; category: string; price: number; currency: Currency;
  compareAt?: number; image?: string; imageAlt?: string; tag?: string; description: string;
  /** Derived from stock; the exact quantity is never sent to the browser. */
  inStock?: boolean;
  /** Approved reviews only. */
  rating?: { average: number; count: number };
};

export type ProductSort = 'featured' | 'newest' | 'price-asc' | 'price-desc';

/** 'unavailable' means the catalogue could not be read (database down): show an error, never sample items. */
export type CatalogueResult = { products: StoreProduct[]; source: 'database' | 'unavailable' };

// Customer-safe fields only — never supplier details or exact stock levels.
const listSelect = {
  id: true, slug: true, name: true, shortDescription: true, description: true, priceAmount: true, priceCurrency: true,
  compareAtAmount: true, isFeatured: true, isNewArrival: true, stockQuantity: true,
  category: { select: { name: true } },
  images: { orderBy: { position: 'asc' as const }, take: 1, select: { url: true, alt: true } },
};

type ListRow = {
  id: string; slug: string; name: string; shortDescription: string | null; description: string | null;
  priceAmount: { toString(): string }; priceCurrency: Currency; compareAtAmount: { toString(): string } | null;
  isFeatured: boolean; isNewArrival: boolean; category: { name: string } | null; images: { url: string; alt: string | null }[];
  stockQuantity?: number;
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
    inStock: p.stockQuantity === undefined ? undefined : p.stockQuantity > 0,
  };
}

const isDeal = (p: StoreProduct) => p.compareAt !== undefined && p.compareAt > p.price;

/** Average approved rating per product (real reviews only). */
async function ratingsFor(ids: string[]) {
  if (ids.length === 0) return new Map<string, { average: number; count: number }>();
  const rows = await prisma.review.groupBy({ by: ['productId'], where: { productId: { in: ids }, status: 'APPROVED' }, _avg: { rating: true }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.productId, { average: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count._all }]));
}

/** Active products from the shared database (managed in the Admin Portal). Real products only. */
export async function getStoreProducts(opts: { limit?: number; q?: string; categorySlug?: string; newOnly?: boolean; featuredOnly?: boolean; dealsOnly?: boolean; sort?: ProductSort; excludeIds?: string[] } = {}): Promise<CatalogueResult> {
  try {
    const orderBy =
      opts.sort === 'newest' ? [{ createdAt: 'desc' as const }]
      : opts.sort === 'price-asc' ? [{ priceAmount: 'asc' as const }, { createdAt: 'desc' as const }]
      : opts.sort === 'price-desc' ? [{ priceAmount: 'desc' as const }, { createdAt: 'desc' as const }]
      : [{ isFeatured: 'desc' as const }, { createdAt: 'desc' as const }];
    const rows = await prisma.product.findMany({
      where: {
        status: 'ACTIVE',
        ...(opts.newOnly ? { isNewArrival: true } : {}),
        ...(opts.featuredOnly ? { isFeatured: true } : {}),
        ...(opts.dealsOnly ? { compareAtAmount: { not: null } } : {}),
        ...(opts.excludeIds?.length ? { id: { notIn: opts.excludeIds } } : {}),
        ...(opts.categorySlug ? { category: { slug: opts.categorySlug, isActive: true } } : {}),
        ...(opts.q
          ? { OR: [{ name: { contains: opts.q, mode: 'insensitive' as const } }, { shortDescription: { contains: opts.q, mode: 'insensitive' as const } }, { sku: { equals: opts.q, mode: 'insensitive' as const } }, { category: { name: { contains: opts.q, mode: 'insensitive' as const } } }] }
          : {}),
      },
      select: listSelect,
      orderBy,
      // Deals are filtered after reading (compare-at must be above the price), so read a little more.
      take: opts.limit && opts.dealsOnly ? opts.limit * 4 : opts.limit,
    });
    let products = rows.map((r) => toStoreProduct(r as ListRow));
    if (opts.dealsOnly) products = products.filter(isDeal).slice(0, opts.limit ?? undefined);
    const ratings = await ratingsFor(products.map((p) => p.id));
    products = products.map((p) => (ratings.has(p.id) ? { ...p, rating: ratings.get(p.id) } : p));
    return { source: 'database', products };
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
    const counts = await prisma.product.groupBy({ by: ['categoryId'], where: { status: 'ACTIVE', categoryId: { in: rows.map((r) => r.id) } }, _count: { _all: true } });
    return rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.imageUrl || c.products[0]?.images[0]?.url || null, productCount: counts.find((x) => x.categoryId === c.id)?._count._all ?? 0 }));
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
        sku: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true,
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
      weightKg: rest.weightKg ? Number(rest.weightKg.toString()) : null,
      dimensionsCm: rest.lengthCm && rest.widthCm && rest.heightCm ? [rest.lengthCm, rest.widthCm, rest.heightCm].map((d) => Number(d.toString())) : null,
    };
  } catch {
    return null;
  }
}

export function formatPrice(amount: number, currency: Currency = 'NGN') {
  return formatCurrency(amount, currency, { decimals: false });
}
