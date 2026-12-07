import { prisma } from './prisma';

export type Currency = 'NGN' | 'USD';

export type StoreProduct = {
  id: string; slug?: string; name: string; category: string; price: number; currency: Currency;
  compareAt?: number; image?: string; imageAlt?: string; tag?: string; description: string;
  /** true for the illustrative starter items, which are not real products and cannot be bought */
  preview?: boolean;
};

// Illustrative starter catalogue (development preview only). Shown ONLY when the database has no
// active products yet or cannot be reached. These items cannot be added to the cart.
export const starterProducts: StoreProduct[] = [
  { id: 'p1', name: 'Ribbed Ceramic Dinner Set', category: 'Dining & Serveware', price: 68500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=85', tag: 'Bestseller', description: 'A timeless dinnerware set for everyday meals and special gatherings.', preview: true },
  { id: 'p2', name: 'Minimalist Electric Kettle', category: 'Kitchen Appliances', price: 42500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1594213114663-d94db9b1719a?auto=format&fit=crop&w=900&q=85', tag: 'Popular', description: 'A clean, modern kettle designed for everyday convenience.', preview: true },
  { id: 'p3', name: 'Wood & Silicone Utensil Set', category: 'Kitchen Gadgets', price: 18900, currency: 'NGN', image: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=900&q=85', description: 'Practical cooking tools with a warm, contemporary finish.', preview: true },
  { id: 'p4', name: 'Glass Pantry Storage Set', category: 'Storage & Organisation', price: 32000, currency: 'NGN', image: 'https://images.unsplash.com/photo-1603199506016-b9a594b593c0?auto=format&fit=crop&w=900&q=85', tag: 'New', description: 'Bring calm and order to your pantry with reusable storage jars.', preview: true },
];

export type CatalogueResult = { products: StoreProduct[]; source: 'database' | 'starter' };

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

/**
 * Active products from the shared database (managed in the Admin Portal).
 * Falls back to the starter preview only when there are no active products at all (and no filter
 * was applied) or the database is unreachable.
 */
export async function getStoreProducts(opts: { limit?: number; q?: string; categorySlug?: string; newOnly?: boolean } = {}): Promise<CatalogueResult> {
  const filtered = Boolean(opts.q || opts.categorySlug || opts.newOnly);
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
    if (rows.length === 0 && !filtered) {
      const any = await prisma.product.count({ where: { status: 'ACTIVE' } });
      if (any === 0) return { products: opts.limit ? starterProducts.slice(0, opts.limit) : starterProducts, source: 'starter' };
    }
    return { source: 'database', products: rows.map((r) => toStoreProduct(r as ListRow)) };
  } catch (err) {
    console.error('[storefront] catalogue unavailable, showing starter preview', err instanceof Error ? err.message : err);
    return { products: opts.limit ? starterProducts.slice(0, opts.limit) : starterProducts, source: 'starter' };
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

export function slugify(input: string) {
  return input.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
