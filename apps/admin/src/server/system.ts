import { access, constants, mkdir } from 'node:fs/promises';
import { prisma } from '@flicker/db';
import { getMaxUploadBytes, getUploadDir } from '@flicker/db/storage';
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
  const [admins, activeSessions] = await Promise.all([
    prisma.adminUser.groupBy({ by: ['role', 'isActive'], _count: { _all: true } }),
    prisma.adminSession.count({ where: { expiresAt: { gt: new Date() } } }),
  ]);
  return {
    uploadDir,
    uploadDirConfigured: Boolean(process.env.UPLOAD_DIR),
    uploadWritable,
    uploadError,
    maxUploadMb: Math.round((getMaxUploadBytes() / 1024 / 1024) * 10) / 10,
    sessionTtlHours: config.sessionTtlHours,
    cookieSecure: config.cookieSecure,
    lowStockThreshold: config.lowStockThreshold,
    paymentsEnabled: false,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    admins,
    activeSessions,
  };
}
