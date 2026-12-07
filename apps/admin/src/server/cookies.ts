import { prisma } from '@flicker/db';
import type { z } from 'zod';
import type { cookieSettingsInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { ServiceError } from './errors';

export function currentCookieSettings() {
  return prisma.cookieSettingsRevision.findFirst({ orderBy: { version: 'desc' } });
}

export function cookieSettingsHistory(take = 50) {
  return prisma.cookieSettingsRevision.findMany({ orderBy: { version: 'desc' }, take });
}

/**
 * Saves cookie texts as a new revision (history is never overwritten). When the change is material
 * (for example a new analytics tool), consentVersion goes up and every visitor is asked again.
 */
export async function saveCookieSettings(input: z.infer<typeof cookieSettingsInput>, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.cookieSettingsRevision.findFirst({ orderBy: { version: 'desc' } });
    if (!current) throw new ServiceError(409, 'Cookie settings have not been initialised yet. Restart the Admin Portal.');
    const { materialChange, changeNote, ...texts } = input;
    const rev = await tx.cookieSettingsRevision.create({
      data: { ...texts, version: current.version + 1, consentVersion: current.consentVersion + (materialChange ? 1 : 0), changeNote: changeNote ?? null, createdByName: actor.name },
    });
    await recordAudit(tx, actor, {
      action: 'cookies.settings',
      entityType: 'CookieSettings',
      entityId: rev.id,
      summary: `Saved cookie settings version ${rev.version}${materialChange ? `; material change: visitors will be asked again (consent version ${rev.consentVersion})` : ''}.`,
    });
    return rev;
  });
}

/** Aggregate consent statistics. Records hold no personal data (random id only). */
export async function consentStats(days = 30) {
  const since = new Date(Date.now() - days * 86400_000);
  const where = { createdAt: { gte: since } };
  const [byAction, functional, analytics, marketing, total] = await Promise.all([
    prisma.cookieConsent.groupBy({ by: ['action'], where, _count: { _all: true } }),
    prisma.cookieConsent.count({ where: { ...where, functional: true } }),
    prisma.cookieConsent.count({ where: { ...where, analytics: true } }),
    prisma.cookieConsent.count({ where: { ...where, marketing: true } }),
    prisma.cookieConsent.count({ where }),
  ]);
  const counts = Object.fromEntries(byAction.map((r) => [r.action, r._count._all])) as Partial<Record<string, number>>;
  return { days, total, counts, allowed: { functional, analytics, marketing } };
}

export function recentConsents(take = 25) {
  return prisma.cookieConsent.findMany({ orderBy: { createdAt: 'desc' }, take });
}
