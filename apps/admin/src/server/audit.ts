import { prisma, type Prisma } from '@flicker/db';

export type AuditActor = { id: string | null; name: string };
type Db = Prisma.TransactionClient | typeof prisma;

/** Records an administrative change. Summaries must never contain passwords, tokens or payment data. */
export function recordAudit(db: Db, actor: AuditActor, entry: { action: string; entityType: string; entityId?: string | null; summary: string }) {
  return db.adminAuditLog.create({
    data: { adminUserId: actor.id, adminName: actor.name, action: entry.action, entityType: entry.entityType, entityId: entry.entityId ?? null, summary: entry.summary.slice(0, 1000) },
  });
}

export const AUDIT_PAGE_SIZE = 50;

export async function listAudit(q: { entityType?: string | null; page: number }) {
  const where: Prisma.AdminAuditLogWhereInput = q.entityType ? { entityType: q.entityType } : {};
  const [total, items] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE }),
  ]);
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

export function auditFor(entityType: string, entityId: string, take = 30) {
  return prisma.adminAuditLog.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'desc' }, take });
}
