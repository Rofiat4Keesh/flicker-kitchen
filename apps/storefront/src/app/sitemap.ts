import type { MetadataRoute } from 'next';
import { prisma } from '@flicker/db';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-dynamic';

/** Public pages, active products and published policies only. Drafts and private pages are never listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = ['/', '/shop', '/about', '/contact', '/policies'].map((p) => ({ url: `${SITE_URL}${p === '/' ? '' : p}`, changeFrequency: 'weekly', priority: p === '/' ? 1 : 0.7 }));
  try {
    const [products, policies] = await Promise.all([
      prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 5000 }),
      prisma.policy.findMany({ where: { publishedRevisionId: { not: null } }, select: { slug: true, publishedAt: true } }),
    ]);
    return [
      ...fixed,
      ...products.map((p) => ({ url: `${SITE_URL}/products/${p.slug}`, lastModified: p.updatedAt, changeFrequency: 'weekly' as const, priority: 0.8 })),
      ...policies.map((p) => ({ url: `${SITE_URL}/policies/${p.slug}`, lastModified: p.publishedAt ?? undefined, changeFrequency: 'monthly' as const, priority: 0.3 })),
    ];
  } catch {
    return fixed; // database unavailable: still serve the fixed pages
  }
}
