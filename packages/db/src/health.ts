import { createHash } from 'node:crypto';
import { prisma } from './index';

/**
 * What a running app sees in the shared database: the number of Active products and a short
 * fingerprint of the catalogue. The Storefront and Admin Portal compute it the same way, so the
 * Admin Portal can tell staff whether the shop is connected to the same database (a different
 * DATABASE_URL on the Storefront is one reason the shop shows "New products are coming soon").
 * The fingerprint is a one-way hash: it reveals no database name, address or data.
 */
export async function catalogueSnapshot(): Promise<{ activeProducts: number; totalProducts: number; fingerprint: string }> {
  const [row] = await prisma.$queryRaw<{ db: string; total: bigint; active: bigint; latest: Date | null; first: string | null }[]>`
    SELECT current_database() AS db,
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active,
           MAX("updatedAt") AS latest,
           MIN(id) AS first
    FROM "Product"`;
  const fingerprint = createHash('sha256')
    .update([row.db, String(row.total), row.latest?.toISOString() ?? '', row.first ?? ''].join('|'))
    .digest('hex')
    .slice(0, 16);
  return { activeProducts: Number(row.active), totalProducts: Number(row.total), fingerprint };
}
