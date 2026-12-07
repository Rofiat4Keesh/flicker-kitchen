import { prisma, type Prisma } from '@flicker/db';
import type { z } from 'zod';
import type { policyCreateInput, policyDraftInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';
import { DEFAULT_COOKIE_SETTINGS, POLICY_DRAFTS, TO_CONFIRM_MARKER } from './policy-drafts';

/**
 * Policy workflow: DRAFT (editable) -> APPROVED (locked) -> published (the policy points at it).
 * Every revision is kept. Only one open draft per policy at a time. A revision that still contains a
 * "[TO CONFIRM" marker cannot be approved, so unconfirmed business terms can never be published.
 */

const revisionSummary = {
  id: true, version: true, title: true, status: true, changeNote: true, effectiveDate: true,
  createdByName: true, updatedByName: true, approvedByName: true, approvedAt: true, firstPublishedAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.PolicyRevisionSelect;

/** Creates the initial draft policies and cookie settings if they do not exist yet. Never changes existing rows. */
export async function ensurePolicyDefaults() {
  let created = 0;
  for (const d of POLICY_DRAFTS) {
    const existing = await prisma.policy.findUnique({ where: { slug: d.slug }, select: { id: true } });
    if (existing) continue;
    try {
      await prisma.policy.create({
        data: {
          slug: d.slug, title: d.title, sortOrder: d.sortOrder,
          revisions: { create: { version: 1, title: d.title, body: d.body, status: 'DRAFT', createdByName: 'System (initial draft)', changeNote: 'Initial draft for review. Contains [TO CONFIRM] items.' } },
        },
      });
      created++;
    } catch (err) {
      // Another process created it at the same moment (unique slug): fine.
      if (!(err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P2002')) throw err;
    }
  }
  if ((await prisma.cookieSettingsRevision.count()) === 0) {
    try {
      await prisma.cookieSettingsRevision.create({ data: { version: 1, consentVersion: 1, ...DEFAULT_COOKIE_SETTINGS, createdByName: 'System (initial settings)', changeNote: 'Initial settings.' } });
    } catch (err) {
      if (!(err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P2002')) throw err;
    }
  }
  return { policiesCreated: created };
}

export async function listPolicies() {
  const policies = await prisma.policy.findMany({
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    include: {
      publishedRevision: { select: { version: true, effectiveDate: true } },
      revisions: { select: { version: true, status: true, updatedAt: true }, orderBy: { version: 'desc' }, take: 1 },
      _count: { select: { revisions: true } },
    },
  });
  return policies.map((p) => ({
    id: p.id, slug: p.slug, title: p.title, publishedAt: p.publishedAt,
    published: p.publishedRevision ? { version: p.publishedRevision.version, effectiveDate: p.publishedRevision.effectiveDate } : null,
    latest: p.revisions[0] ?? null,
    revisionCount: p._count.revisions,
  }));
}

export async function getPolicy(id: string) {
  const policy = await prisma.policy.findUnique({
    where: { id },
    include: { revisions: { select: revisionSummary, orderBy: { version: 'desc' } } },
  });
  if (!policy) throw notFound('Policy');
  return policy;
}

export async function getRevision(policyId: string, revisionId: string) {
  const rev = await prisma.policyRevision.findFirst({ where: { id: revisionId, policyId }, include: { policy: true } });
  if (!rev) throw notFound('Policy version');
  return rev;
}

export async function createPolicy(input: z.infer<typeof policyCreateInput>, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const max = await tx.policy.aggregate({ _max: { sortOrder: true } });
    const policy = await tx.policy.create({
      data: {
        slug: input.slug, title: input.title, sortOrder: (max._max.sortOrder ?? 0) + 10,
        revisions: { create: { version: 1, title: input.title, body: `${TO_CONFIRM_MARKER}: write this policy.]\n\n## Contact us\nEmail: [contact@flickerkitchensyn.com](mailto:contact@flickerkitchensyn.com)`, createdById: actor.id, createdByName: actor.name, changeNote: 'New policy.' } },
      },
      include: { revisions: { select: { id: true } } },
    });
    await recordAudit(tx, actor, { action: 'policy.create', entityType: 'Policy', entityId: policy.id, summary: `Created policy "${input.title}" (/policies/${input.slug}) as a draft.` });
    return { id: policy.id, revisionId: policy.revisions[0].id };
  });
}

/** Starts a new draft, copied from the given revision or from the latest one. */
export async function createDraft(policyId: string, actor: AuditActor, fromRevisionId?: string) {
  return prisma.$transaction(async (tx) => {
    const policy = await tx.policy.findUnique({ where: { id: policyId }, select: { id: true, title: true, publishedRevisionId: true } });
    if (!policy) throw notFound('Policy');
    const open = await tx.policyRevision.findFirst({ where: { policyId, status: 'DRAFT' }, select: { id: true, version: true } });
    if (open) throw new ServiceError(409, `Version ${open.version} is already an open draft. Edit that draft instead.`);
    const source = fromRevisionId
      ? await tx.policyRevision.findFirst({ where: { id: fromRevisionId, policyId } })
      : await tx.policyRevision.findFirst({ where: { policyId }, orderBy: { version: 'desc' } });
    if (!source) throw notFound('Policy version');
    const max = await tx.policyRevision.aggregate({ where: { policyId }, _max: { version: true } });
    const version = (max._max.version ?? 0) + 1;
    const rev = await tx.policyRevision.create({
      data: { policyId, version, title: source.title, body: source.body, status: 'DRAFT', createdById: actor.id, createdByName: actor.name, changeNote: `Based on version ${source.version}.` },
      select: { id: true, version: true },
    });
    await recordAudit(tx, actor, { action: 'policy.draft', entityType: 'Policy', entityId: policyId, summary: `Started draft version ${rev.version} of "${policy.title}" from version ${source.version}.` });
    return rev;
  });
}

function toDate(d: string | null | undefined): Date | null {
  return d ? new Date(`${d}T00:00:00.000Z`) : null;
}

export async function updateDraft(policyId: string, revisionId: string, input: z.infer<typeof policyDraftInput>, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const rev = await tx.policyRevision.findFirst({ where: { id: revisionId, policyId }, select: { id: true, status: true, version: true } });
    if (!rev) throw notFound('Policy version');
    if (rev.status !== 'DRAFT') throw new ServiceError(409, 'Approved versions cannot be edited. Start a new draft instead.');
    const updated = await tx.policyRevision.update({
      where: { id: revisionId },
      data: { title: input.title, body: input.body, changeNote: input.changeNote ?? null, effectiveDate: toDate(input.effectiveDate), updatedByName: actor.name },
      select: { id: true, version: true, updatedAt: true },
    });
    await recordAudit(tx, actor, { action: 'policy.edit', entityType: 'Policy', entityId: policyId, summary: `Saved draft version ${rev.version} ("${input.title}").` });
    return updated;
  });
}

export function countToConfirm(text: string): number {
  return text.split(TO_CONFIRM_MARKER).length - 1;
}

export async function approveRevision(policyId: string, revisionId: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const rev = await tx.policyRevision.findFirst({ where: { id: revisionId, policyId }, select: { id: true, status: true, version: true, title: true, body: true } });
    if (!rev) throw notFound('Policy version');
    if (rev.status !== 'DRAFT') throw new ServiceError(409, 'Only drafts can be approved.');
    const open = countToConfirm(rev.title) + countToConfirm(rev.body);
    if (open > 0) throw new ServiceError(409, `This draft still has ${open} item${open === 1 ? '' : 's'} marked "[TO CONFIRM…]". Replace each with the confirmed business decision before approving.`);
    // Conditional update: two people approving at once cannot both succeed.
    const r = await tx.policyRevision.updateMany({ where: { id: revisionId, status: 'DRAFT' }, data: { status: 'APPROVED', approvedById: actor.id, approvedByName: actor.name, approvedAt: new Date() } });
    if (r.count === 0) throw new ServiceError(409, 'Only drafts can be approved.');
    await recordAudit(tx, actor, { action: 'policy.approve', entityType: 'Policy', entityId: policyId, summary: `Approved version ${rev.version} ("${rev.title}").` });
    return { id: rev.id, status: 'APPROVED' as const };
  });
}

export async function publishRevision(policyId: string, revisionId: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const rev = await tx.policyRevision.findFirst({ where: { id: revisionId, policyId }, include: { policy: { select: { slug: true, title: true } } } });
    if (!rev) throw notFound('Policy version');
    if (rev.status !== 'APPROVED') throw new ServiceError(409, 'Only approved versions can be published. Approve the draft first.');
    const now = new Date();
    await tx.policyRevision.update({ where: { id: rev.id }, data: { effectiveDate: rev.effectiveDate ?? new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z'), firstPublishedAt: rev.firstPublishedAt ?? now } });
    await tx.policy.update({ where: { id: policyId }, data: { publishedRevisionId: rev.id, publishedAt: now, title: rev.title } });
    await recordAudit(tx, actor, { action: 'policy.publish', entityType: 'Policy', entityId: policyId, summary: `Published version ${rev.version} of "${rev.title}" at /policies/${rev.policy.slug}.` });
    return { id: rev.id, publishedAt: now };
  });
}

export async function unpublishPolicy(policyId: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const policy = await tx.policy.findUnique({ where: { id: policyId }, include: { publishedRevision: { select: { version: true } } } });
    if (!policy) throw notFound('Policy');
    if (!policy.publishedRevisionId) throw new ServiceError(409, 'This policy is not published.');
    await tx.policy.update({ where: { id: policyId }, data: { publishedRevisionId: null, publishedAt: null } });
    await recordAudit(tx, actor, { action: 'policy.unpublish', entityType: 'Policy', entityId: policyId, summary: `Unpublished "${policy.title}" (was version ${policy.publishedRevision?.version}).` });
    return { id: policyId };
  });
}
