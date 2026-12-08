import { prisma, type Prisma } from '@flicker/db';
import type { z } from 'zod';
import type { policyCreateInput, policyDraftInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';
import { DEFAULT_COOKIE_SETTINGS, POLICY_DRAFTS, POLICY_DRAFT_SET, SYSTEM_DRAFT_AUTHOR, SYSTEM_PUBLISHER, TO_CONFIRM_MARKER } from './policy-drafts';

/**
 * Policy workflow: DRAFT (editable) -> APPROVED (locked) -> published (the policy points at it).
 * Every revision is kept. Only one open draft per policy at a time. A revision that still contains a
 * "[TO CONFIRM" marker cannot be approved, so unconfirmed business terms can never be published.
 */

const revisionSummary = {
  id: true, version: true, title: true, status: true, changeNote: true, effectiveDate: true,
  createdByName: true, updatedByName: true, approvedByName: true, approvedAt: true, firstPublishedAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.PolicyRevisionSelect;

/**
 * Creates the initial draft policies and cookie settings if they do not exist yet. A policy whose only
 * revision is the untouched system draft (version 1, still DRAFT, never edited by staff, never
 * published) is refreshed to the current draft text. Anything edited, approved or published by staff
 * is never changed.
 */
export async function ensurePolicyDefaults() {
  let created = 0;
  let refreshed = 0;
  const changeNote = `System text (set ${POLICY_DRAFT_SET}).`;
  for (const d of POLICY_DRAFTS) {
    const existing = await prisma.policy.findUnique({
      where: { slug: d.slug },
      select: { id: true, publishedRevisionId: true, revisions: { select: { id: true, version: true, status: true, createdByName: true, updatedByName: true, body: true, title: true } } },
    });
    if (existing) {
      const only = existing.revisions.length === 1 ? existing.revisions[0] : null;
      const untouched = only && !existing.publishedRevisionId && only.version === 1 && only.status === 'DRAFT'
        && only.createdByName === SYSTEM_DRAFT_AUTHOR && !only.updatedByName;
      if (untouched && (only.body !== d.body || only.title !== d.title)) {
        // updateMany with the same conditions so a concurrent staff edit is never overwritten.
        const r = await prisma.policyRevision.updateMany({
          where: { id: only.id, status: 'DRAFT', createdByName: SYSTEM_DRAFT_AUTHOR, updatedByName: null },
          data: { body: d.body, title: d.title, changeNote },
        });
        if (r.count) {
          await prisma.policy.update({ where: { id: existing.id }, data: { title: d.title, sortOrder: d.sortOrder } });
          refreshed++;
        }
      }
      continue;
    }
    try {
      await prisma.policy.create({
        data: {
          slug: d.slug, title: d.title, sortOrder: d.sortOrder,
          revisions: { create: { version: 1, title: d.title, body: d.body, status: 'DRAFT', createdByName: SYSTEM_DRAFT_AUTHOR, changeNote } },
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
  const published = await publishSystemPolicies();
  return { policiesCreated: created, policiesRefreshed: refreshed, policiesPublished: published };
}

export const SYSTEM_PUBLISHED_KEY = 'policies.systemPublishedSet';

/**
 * Publishes the current system texts once (management instruction, December 2026), only for policies
 * that have NO published version: anything staff have published is never replaced, and a policy staff
 * unpublish later is not re-published (the store setting records that this set was already applied).
 * An untouched system draft is approved and published in place; otherwise a new approved version is
 * added and published, leaving any staff draft open. Texts with "[TO CONFIRM" are never published.
 * Publication is recorded as a system action, not as a legal review.
 * When the system text set changes, a policy whose live version is still the system's own published
 * text (no staff version since) is updated to the new text as a new version; staff texts are kept.
 */
export async function publishSystemPolicies() {
  const done = await prisma.storeSetting.findUnique({ where: { key: SYSTEM_PUBLISHED_KEY } });
  if (done && Number((done.value as { set?: number } | null)?.set ?? 0) >= POLICY_DRAFT_SET) return 0;
  let published = 0;
  const now = new Date();
  const effectiveDate = new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z');
  const note = `Published on management instruction (system text set ${POLICY_DRAFT_SET}). Not a legal review: see docs/legal-review.`;
  const actor = { id: null, name: SYSTEM_PUBLISHER };
  for (const d of POLICY_DRAFTS) {
    if (countToConfirm(d.body) + countToConfirm(d.title) > 0) continue;
    await prisma.$transaction(async (tx) => {
      const policy = await tx.policy.findUnique({ where: { slug: d.slug }, select: { id: true, publishedRevisionId: true, revisions: { orderBy: { version: 'desc' }, select: { id: true, version: true, status: true, createdByName: true, updatedByName: true, approvedByName: true, title: true, body: true } } } });
      if (!policy) return;
      if (policy.publishedRevisionId) {
        // Already published: only a newer system text replaces it, and only while the published
        // version is the system's own and staff have not started another version since.
        const live = policy.revisions.find((r) => r.id === policy.publishedRevisionId);
        const latest = policy.revisions[0];
        if (!live || latest.id !== live.id || live.approvedByName !== SYSTEM_PUBLISHER || (live.body === d.body && live.title === d.title)) return;
        const rev = await tx.policyRevision.create({ data: {
          policyId: policy.id, version: live.version + 1, title: d.title, body: d.body, status: 'APPROVED', createdByName: SYSTEM_PUBLISHER,
          changeNote: `Updated on management instruction (system text set ${POLICY_DRAFT_SET}: provisional international delivery rate). Not a legal review: see docs/legal-review.`,
          effectiveDate, approvedByName: SYSTEM_PUBLISHER, approvedAt: now, firstPublishedAt: now,
        } });
        const r = await tx.policy.updateMany({ where: { id: policy.id, publishedRevisionId: live.id }, data: { publishedRevisionId: rev.id, publishedAt: now, title: d.title } });
        if (r.count === 0) throw new Error('concurrent publish');
        await recordAudit(tx, actor, { action: 'policy.publish', entityType: 'Policy', entityId: policy.id, summary: `Published version ${rev.version} of "${d.title}" at /policies/${d.slug}, replacing system version ${live.version} (system text set ${POLICY_DRAFT_SET}, management instruction; not a legal review).` });
        published++;
        return;
      }
      const untouched = policy.revisions.length === 1 && policy.revisions[0].status === 'DRAFT' && policy.revisions[0].createdByName === SYSTEM_DRAFT_AUTHOR && !policy.revisions[0].updatedByName ? policy.revisions[0] : null;
      const data = { title: d.title, body: d.body, status: 'APPROVED' as const, changeNote: note, effectiveDate, approvedByName: SYSTEM_PUBLISHER, approvedAt: now, firstPublishedAt: now };
      const rev = untouched
        ? await tx.policyRevision.update({ where: { id: untouched.id }, data })
        : await tx.policyRevision.create({ data: { ...data, policyId: policy.id, version: (policy.revisions[0]?.version ?? 0) + 1, createdByName: SYSTEM_PUBLISHER } });
      // Conditional: never overwrite a version staff published at the same moment.
      const r = await tx.policy.updateMany({ where: { id: policy.id, publishedRevisionId: null }, data: { publishedRevisionId: rev.id, publishedAt: now, title: d.title, sortOrder: d.sortOrder } });
      if (r.count === 0) throw new Error('concurrent publish');
      await recordAudit(tx, actor, { action: 'policy.publish', entityType: 'Policy', entityId: policy.id, summary: `Published version ${rev.version} of "${d.title}" at /policies/${d.slug} (system text set ${POLICY_DRAFT_SET}, management instruction; not a legal review).` });
      published++;
    }).catch((e) => { if (!(e instanceof Error && e.message === 'concurrent publish')) throw e; });
  }
  const value = { set: POLICY_DRAFT_SET, at: now.toISOString(), published };
  await prisma.storeSetting.upsert({ where: { key: SYSTEM_PUBLISHED_KEY }, create: { key: SYSTEM_PUBLISHED_KEY, value, updatedByName: SYSTEM_PUBLISHER }, update: { value, updatedByName: SYSTEM_PUBLISHER } });
  return published;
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
