import { catalogueSnapshot } from '@flicker/db/health';
import { access, constants, mkdir } from 'node:fs/promises';
import { prisma } from '@flicker/db';
import { getMaxUploadBytes, getUploadDir, resolveUploadPath } from '@flicker/db/storage';
import { config } from '../lib/config';

/** Read-only operational status for the Owner-only Settings page. Never returns secrets. */
export async function getSystemStatus() {
  let uploadDir = '';
  let uploadWritable = false;
  let uploadError: string | null = null;
  try {
    uploadDir = getUploadDir();
    await mkdir(uploadDir, { recursive: true });
    await access(uploadDir, constants.W_OK);
    uploadWritable = true;
  } catch (e) {
    uploadError = e instanceof Error ? e.message : String(e);
  }
  const [admins, activeSessions, catalogue] = await Promise.all([
    prisma.adminUser.groupBy({ by: ['role', 'isActive'], _count: { _all: true } }),
    prisma.adminSession.count({ where: { expiresAt: { gt: new Date() } } }),
    catalogueHealth(),
  ]);
  return {
    uploadDir,
    uploadDirConfigured: Boolean(process.env.UPLOAD_DIR),
    uploadWritable,
    uploadError,
    maxUploadMb: Math.round((getMaxUploadBytes() / 1024 / 1024) * 10) / 10,
    sessionTtlHours: config.sessionTtlHours,
    lowStockThreshold: config.lowStockThreshold,
    paymentsEnabled: false,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    admins,
    activeSessions,
    catalogue,
  };
}

/**
 * Why products or images might be missing from the shop: products not set to Active, active
 * products without images, and image records whose file is not on this server's disk.
 */
export async function catalogueHealth() {
  const [byStatus, activeWithoutImages, recentImages, snapshot] = await Promise.all([
    prisma.product.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.product.count({ where: { status: 'ACTIVE', images: { none: {} } } }),
    prisma.productImage.findMany({ where: { url: { startsWith: '/uploads/' } }, orderBy: { id: 'desc' }, take: 200, select: { url: true, product: { select: { id: true, name: true } } } }),
    catalogueSnapshot(),
  ]);
  const missingFiles: { url: string; productId: string; productName: string }[] = [];
  for (const img of recentImages) {
    const file = resolveUploadPath(img.url.replace(/^\/uploads\//, '').split('/'));
    const ok = file ? await access(file, constants.R_OK).then(() => true, () => false) : false;
    if (!ok) missingFiles.push({ url: img.url, productId: img.product.id, productName: img.product.name });
  }
  const count = (st: string) => byStatus.find((b) => b.status === st)?._count._all ?? 0;
  return {
    active: count('ACTIVE'), draft: count('DRAFT'), archived: count('ARCHIVED'),
    activeWithoutImages,
    snapshot,
    checkedImages: recentImages.length,
    missingFiles: missingFiles.slice(0, 20),
    missingFileCount: missingFiles.length,
    sampleImageUrl: recentImages.find((i) => !missingFiles.some((m) => m.url === i.url))?.url ?? null,
  };
}
