import { prisma } from './prisma';

export type StoreProduct = {
  id: string; name: string; category: string; price: number; currency: 'NGN' | 'USD';
  image?: string; imageAlt?: string; tag?: string; description: string;
};

// Illustrative starter catalogue (development preview only). Shown ONLY when the database has no
// active products yet or cannot be reached, so the shop never renders empty during setup.
export const starterProducts: StoreProduct[] = [
  { id: 'p1', name: 'Ribbed Ceramic Dinner Set', category: 'Dining & Serveware', price: 68500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=85', tag: 'Bestseller', description: 'A timeless dinnerware set for everyday meals and special gatherings.' },
  { id: 'p2', name: 'Minimalist Electric Kettle', category: 'Kitchen Appliances', price: 42500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1594213114663-d94db9b1719a?auto=format&fit=crop&w=900&q=85', tag: 'Popular', description: 'A clean, modern kettle designed for everyday convenience.' },
  { id: 'p3', name: 'Wood & Silicone Utensil Set', category: 'Kitchen Gadgets', price: 18900, currency: 'NGN', image: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=900&q=85', description: 'Practical cooking tools with a warm, contemporary finish.' },
  { id: 'p4', name: 'Glass Pantry Storage Set', category: 'Storage & Organisation', price: 32000, currency: 'NGN', image: 'https://images.unsplash.com/photo-1603199506016-b9a594b593c0?auto=format&fit=crop&w=900&q=85', tag: 'New', description: 'Bring calm and order to your pantry with reusable storage jars.' },
];


export type CatalogueResult = { products: StoreProduct[]; source: 'database' | 'starter' };

/**
 * Active products from the shared database (managed in the Admin Portal).
 * Only customer-safe fields are selected — never supplier details or exact stock levels.
 */
export async function getStoreProducts(opts: { limit?: number; featuredFirst?: boolean } = {}): Promise<CatalogueResult> {
  try {
    const rows = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true, name: true, shortDescription: true, description: true, priceAmount: true, priceCurrency: true,
        isFeatured: true, isNewArrival: true,
        category: { select: { name: true } },
        images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: opts.limit,
    });
    if (rows.length === 0) return { products: opts.limit ? starterProducts.slice(0, opts.limit) : starterProducts, source: 'starter' };
    return {
      source: 'database',
      products: rows.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category?.name ?? 'FLICKER',
        price: Number(p.priceAmount),
        currency: p.priceCurrency,
        image: p.images[0]?.url,
        imageAlt: p.images[0]?.alt ?? p.name,
        tag: p.isNewArrival ? 'New' : p.isFeatured ? 'Featured' : undefined,
        description: p.shortDescription ?? p.description ?? '',
      })),
    };
  } catch (err) {
    console.error('[storefront] catalogue unavailable, showing starter preview', err instanceof Error ? err.message : err);
    return { products: opts.limit ? starterProducts.slice(0, opts.limit) : starterProducts, source: 'starter' };
  }
}

export function formatPrice(amount: number, currency: 'NGN' | 'USD' = 'NGN') {
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
    style: 'currency', currency, maximumFractionDigits: 0,
  }).format(amount);
}
