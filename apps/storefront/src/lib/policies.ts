import { prisma } from '@flicker/db';
import { DEFAULT_COOKIE_SETTINGS } from '@flicker/db/consent';

/** Published policies only. Drafts and approved-but-unpublished versions never reach the shop. */
export async function listPolicies() {
  const policies = await prisma.policy.findMany({
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    select: { slug: true, title: true, publishedRevision: { select: { title: true, effectiveDate: true } } },
  });
  return policies.map((p) => ({ slug: p.slug, title: p.publishedRevision?.title ?? p.title, published: Boolean(p.publishedRevision), effectiveDate: p.publishedRevision?.effectiveDate ?? null }));
}

export async function getPolicyPage(slug: string) {
  const policy = await prisma.policy.findUnique({
    where: { slug },
    select: { slug: true, title: true, publishedRevision: { select: { title: true, body: true, version: true, effectiveDate: true } } },
  });
  if (!policy) return null;
  return { slug: policy.slug, title: policy.publishedRevision?.title ?? policy.title, published: policy.publishedRevision };
}

/** Current cookie banner settings (built-in defaults until the Admin Portal has created them). */
export async function cookieSettings() {
  const s = await prisma.cookieSettingsRevision.findFirst({ orderBy: { version: 'desc' } });
  const base = s ?? { ...DEFAULT_COOKIE_SETTINGS, consentVersion: 1 };
  return {
    bannerText: base.bannerText, necessaryText: base.necessaryText, functionalText: base.functionalText,
    analyticsText: base.analyticsText, marketingText: base.marketingText,
    consentDurationDays: base.consentDurationDays, consentVersion: base.consentVersion,
  };
}
