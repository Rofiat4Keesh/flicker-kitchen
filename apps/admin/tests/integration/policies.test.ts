import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
const REQUIRED = ['terms', 'privacy', 'cookies', 'billing', 'shipping', 'order-processing', 'returns', 'cancellation', 'warranty', 'complaints', 'acceptable-use', 'faq'];
let admin: string;

async function sf(path: string, opts: { json?: unknown; cookie?: string; origin?: string | null } = {}) {
  const method = opts.json !== undefined ? 'POST' : 'GET';
  const headers: Record<string, string> = { 'x-forwarded-for': `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? SF_ORIGIN : opts.origin;
  if (origin && method !== 'GET') headers.origin = origin;
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method, headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined, redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body, headers: res.headers, setCookie: res.headers.get('set-cookie') ?? '' };
}
const consentCookie = (setCookie: string) => /fk_consent=([^;]+)/.exec(setCookie)?.[1];

before(async () => {
  ({ cookie: admin } = await loginAs('ADMIN'));
});
after(() => prisma.$disconnect());

describe('policies: drafts, approval and publishing', () => {
  test('the 12 required policies are published from the system text, with no open markers', async () => {
    const list = await call('/api/policies', { cookie: admin });
    assert.equal(list.status, 200);
    const slugs = list.body.data.map((p: { slug: string }) => p.slug);
    for (const s of REQUIRED) assert.ok(slugs.includes(s), `missing ${s}`);
    for (const s of REQUIRED) {
      const p = await prisma.policy.findUniqueOrThrow({ where: { slug: s }, include: { publishedRevision: true } });
      assert.ok(p.publishedRevision, `${s} is published`);
      assert.equal(p.publishedRevision!.status, 'APPROVED');
      assert.doesNotMatch(p.publishedRevision!.body, /\[TO CONFIRM/, `${s} has no open markers`);
      assert.match(p.publishedRevision!.changeNote ?? '', /Not a legal review/);
    }
    const page = await sf('/policies/terms');
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.body, /being prepared/);
    assert.match(page.body, /FLICKER/);
    const ship = (await sf('/policies/shipping')).body as string;
    for (const t of ['Lagos', '₦4,000', 'Federal Capital Territory', '₦15,000', '5,000']) assert.ok(ship.includes(t), `shipping policy shows ${t}`);
    assert.equal((ship.match(/data-testid="policy-table"/g) ?? []).length, 3, 'zones, weight bands and the international rate render as tables');
    for (const t of ['provisional rate', '₦42,000', '₦21,000', '10–20 business days']) assert.ok(ship.includes(t), `shipping policy shows ${t}`);
    assert.doesNotMatch(ship, /quoted individually: we do not show a price/);
    assert.doesNotMatch(ship, /\| --- \|/, 'no raw table markup');
    assert.match(ship, /data-label="Base fee"/);
    const audit = await prisma.adminAuditLog.findMany({ where: { entityType: 'Policy', action: 'policy.publish', adminName: { startsWith: 'System' } } });
    assert.ok(audit.length >= REQUIRED.length);
    assert.ok(audit.every((a) => /not a legal review/.test(a.summary)));
    assert.equal((await sf('/policies/does-not-exist')).status, 404);
    const old = await sf('/shipping');
    assert.ok([301, 307, 308].includes(old.status));
    assert.match(old.headers.get('location') ?? '', /\/policies\/shipping$/);
  });

  test('system publishing runs once, never replaces a staff version and keeps staff drafts', async () => {
    const { ensurePolicyDefaults, publishSystemPolicies, SYSTEM_PUBLISHED_KEY } = await import('../../src/server/policies');
    const before = await prisma.policy.findMany({ select: { slug: true, publishedRevisionId: true } });
    const again = await ensurePolicyDefaults();
    assert.equal(again.policiesCreated, 0);
    assert.equal(again.policiesPublished, 0, 'already applied');
    const afterRun = await prisma.policy.findMany({ select: { slug: true, publishedRevisionId: true } });
    assert.deepEqual(afterRun, before);

    // Simulate an older database: faq never published and a staff draft open; marker not yet written.
    const faq = await prisma.policy.findUniqueOrThrow({ where: { slug: 'faq' }, include: { revisions: { orderBy: { version: 'desc' } } } });
    const terms = await prisma.policy.findUniqueOrThrow({ where: { slug: 'terms' } });
    const marker = await prisma.storeSetting.findUniqueOrThrow({ where: { key: SYSTEM_PUBLISHED_KEY } });
    await prisma.policy.update({ where: { id: faq.id }, data: { publishedRevisionId: null, publishedAt: null } });
    const staffDraft = await prisma.policyRevision.create({ data: { policyId: faq.id, version: faq.revisions[0].version + 1, title: 'FAQ', body: '## Staff draft\nWork in progress by staff.', status: 'DRAFT', createdByName: 'Staff Member' } });
    await prisma.storeSetting.delete({ where: { key: SYSTEM_PUBLISHED_KEY } });
    try {
      assert.equal(await publishSystemPolicies(), 1, 'only the unpublished policy is published');
      const faqAfter = await prisma.policy.findUniqueOrThrow({ where: { id: faq.id }, include: { publishedRevision: true, revisions: true } });
      assert.equal(faqAfter.publishedRevision!.version, staffDraft.version + 1, 'a new approved version is added');
      assert.equal((await prisma.policyRevision.findUniqueOrThrow({ where: { id: staffDraft.id } })).body, staffDraft.body, 'staff draft untouched');
      assert.equal((await prisma.policy.findUniqueOrThrow({ where: { id: terms.id } })).publishedRevisionId, terms.publishedRevisionId);
      assert.equal(await publishSystemPolicies(), 0, 'marker written: runs once');
    } finally {
      await prisma.storeSetting.upsert({ where: { key: SYSTEM_PUBLISHED_KEY }, update: { value: marker.value as object, updatedByName: marker.updatedByName }, create: { key: SYSTEM_PUBLISHED_KEY, value: marker.value as object, updatedByName: marker.updatedByName } });
    }
  });

  test('a new system text set updates policies still on the system text, never a policy staff have worked on', async () => {
    const { publishSystemPolicies, SYSTEM_PUBLISHED_KEY } = await import('../../src/server/policies');
    const { POLICY_DRAFTS } = await import('../../src/server/policy-drafts');
    const marker = await prisma.storeSetting.findUniqueOrThrow({ where: { key: SYSTEM_PUBLISHED_KEY } });
    const load = (slug: string) => prisma.policy.findUniqueOrThrow({ where: { slug }, include: { publishedRevision: true, revisions: { orderBy: { version: 'desc' } } } });
    const ship = await load('shipping');
    const billing = await load('billing');
    const oldText = 'We also deliver **outside Nigeria on quotation**. (older system text)';
    // Simulate a database published with the previous set: both live versions hold older system text,
    // and staff have started a new draft of the billing policy.
    await prisma.policyRevision.update({ where: { id: ship.publishedRevisionId! }, data: { body: oldText } });
    await prisma.policyRevision.update({ where: { id: billing.publishedRevisionId! }, data: { body: oldText } });
    const staffDraft = await prisma.policyRevision.create({ data: { policyId: billing.id, version: billing.revisions[0].version + 1, title: billing.title, body: '## Staff draft', status: 'DRAFT', createdByName: 'Staff Member' } });
    await prisma.storeSetting.update({ where: { key: SYSTEM_PUBLISHED_KEY }, data: { value: { set: 3 } } });
    try {
      assert.equal(await publishSystemPolicies(), 1, 'only the shipping policy is updated');
      const shipAfter = await load('shipping');
      assert.equal(shipAfter.publishedRevision!.version, ship.publishedRevision!.version + 1, 'a new version; the old one is kept');
      assert.equal(shipAfter.publishedRevision!.body, POLICY_DRAFTS.find((d) => d.slug === 'shipping')!.body);
      assert.match(shipAfter.publishedRevision!.changeNote ?? '', /provisional international delivery rate/);
      assert.equal((await prisma.policyRevision.findUniqueOrThrow({ where: { id: ship.publishedRevisionId! } })).body, oldText, 'history kept');
      const billingAfter = await load('billing');
      assert.equal(billingAfter.publishedRevisionId, billing.publishedRevisionId, 'staff have a newer version: not replaced');
      assert.equal(await publishSystemPolicies(), 0, 'runs once per set');
      assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityId: ship.id, action: 'policy.publish', summary: { contains: 'replacing system version' } } }));
    } finally {
      await prisma.policyRevision.delete({ where: { id: staffDraft.id } });
      await prisma.policyRevision.update({ where: { id: billing.publishedRevisionId! }, data: { body: billing.publishedRevision!.body } });
      await prisma.storeSetting.update({ where: { key: SYSTEM_PUBLISHED_KEY }, data: { value: marker.value as object } });
    }
  });

  test('draft → approve (blocked while [TO CONFIRM] remains) → publish → new version → unpublish; history kept', async () => {
    const slug = `test-policy-${uid()}`;
    const created = await call('/api/policies', { cookie: admin, json: { title: 'Test Warranty Policy', slug } });
    assert.equal(created.status, 201);
    const { id, revisionId: v1 } = created.body.data;

    assert.equal((await call(`/api/policies/${id}/revisions/${v1}/approve`, { cookie: admin, json: {} })).status, 409);
    assert.equal((await call(`/api/policies/${id}/revisions/${v1}/publish`, { cookie: admin, json: {} })).status, 409, 'drafts cannot be published');

    const body1 = '## Cover\nVersion one text for testing the workflow.\n\n- First point\n- Second point with [privacy](/policies/privacy)';
    const saved = await call(`/api/policies/${id}/revisions/${v1}`, { cookie: admin, method: 'PATCH', json: { title: 'Test Warranty Policy', body: body1, changeNote: 'First text', effectiveDate: '2027-01-15' } });
    assert.equal(saved.status, 200);
    assert.equal((await call(`/api/policies/${id}/revisions/${v1}`, { cookie: admin, method: 'PATCH', json: { title: 'x', body: 'short' } })).status, 400);

    assert.equal((await call(`/api/policies/${id}/revisions/${v1}/approve`, { cookie: admin, json: {} })).status, 200);
    assert.equal((await call(`/api/policies/${id}/revisions/${v1}`, { cookie: admin, method: 'PATCH', json: { title: 'Changed', body: body1 } })).status, 409, 'approved versions are locked');
    assert.equal((await sf(`/policies/${slug}`)).body.includes('Version one text'), false, 'approved but not yet published');

    assert.equal((await call(`/api/policies/${id}/revisions/${v1}/publish`, { cookie: admin, json: {} })).status, 200);
    let page = await sf(`/policies/${slug}`);
    assert.match(page.body, /Version one text/);
    assert.match(page.body, /Effective 15 January 2027/);
    assert.match(page.body, /href="\/policies\/privacy"/);

    const v2 = await call(`/api/policies/${id}/revisions`, { cookie: admin, json: {} });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.data.version, 2);
    assert.equal((await call(`/api/policies/${id}/revisions`, { cookie: admin, json: {} })).status, 409, 'only one open draft');
    await call(`/api/policies/${id}/revisions/${v2.body.data.id}`, { cookie: admin, method: 'PATCH', json: { title: 'Test Warranty Policy', body: '## Cover\nVersion two text replaces the first one.' } });
    assert.match((await sf(`/policies/${slug}`)).body, /Version one text/, 'shop keeps showing v1 while v2 is a draft');
    await call(`/api/policies/${id}/revisions/${v2.body.data.id}/approve`, { cookie: admin, json: {} });
    await call(`/api/policies/${id}/revisions/${v2.body.data.id}/publish`, { cookie: admin, json: {} });
    page = await sf(`/policies/${slug}`);
    assert.match(page.body, /Version two text/);
    assert.doesNotMatch(page.body, /Version one text/);

    const detail = await call(`/api/policies/${id}`, { cookie: admin });
    assert.deepEqual(detail.body.data.revisions.map((r: { version: number }) => r.version), [2, 1]);
    assert.ok(detail.body.data.revisions[1].firstPublishedAt, 'v1 kept as previously published');

    assert.equal((await call(`/api/policies/${id}/unpublish`, { cookie: admin, json: {} })).status, 200);
    assert.match((await sf(`/policies/${slug}`)).body, /being prepared/);
    assert.equal((await call(`/api/policies/${id}/unpublish`, { cookie: admin, json: {} })).status, 409);

    const audit = await prisma.adminAuditLog.findMany({ where: { entityType: 'Policy', entityId: id }, orderBy: { createdAt: 'asc' } });
    assert.deepEqual([...new Set(audit.map((a) => a.action))], ['policy.create', 'policy.edit', 'policy.approve', 'policy.publish', 'policy.draft', 'policy.unpublish']);
  });

  test('policy text cannot inject HTML or script links into the shop', async () => {
    const slug = `xss-${uid()}`;
    const { id, revisionId } = (await call('/api/policies', { cookie: admin, json: { title: 'Injection Test', slug } })).body.data;
    const body = 'Hello <script>alert(1)</script> <img src=x onerror=alert(2)>\n\n[click](javascript:alert(3)) and [ok](https://example.com/page)';
    await call(`/api/policies/${id}/revisions/${revisionId}`, { cookie: admin, method: 'PATCH', json: { title: 'Injection Test', body } });
    await call(`/api/policies/${id}/revisions/${revisionId}/approve`, { cookie: admin, json: {} });
    await call(`/api/policies/${id}/revisions/${revisionId}/publish`, { cookie: admin, json: {} });
    const page = (await sf(`/policies/${slug}`)).body as string;
    assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(page, /<script>alert/);
    assert.doesNotMatch(page, /<img src=x/);
    assert.doesNotMatch(page, /javascript:alert/);
    assert.match(page, /href="https:\/\/example.com\/page"/);
  });

  test('roles: only staff with policy permissions can manage; audit log for Super Admin/Admin only', async () => {
    for (const role of ['PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'] as const) {
      const { cookie } = await loginAs(role);
      assert.equal((await call('/api/policies', { cookie })).status, 403, role);
      assert.equal((await call('/api/cookies/settings', { cookie })).status, 403, role);
      assert.equal((await call('/api/audit', { cookie })).status, 403, role);
      const p = await call('/policies', { cookie });
      assert.equal(p.status, 307);
      assert.match(p.headers.get('location') ?? '', /\/forbidden/);
    }
    for (const path of ['/policies', '/cookies', '/audit']) assert.equal((await call(path, { cookie: admin })).status, 200, path);
    const terms = await prisma.policy.findUniqueOrThrow({ where: { slug: 'terms' }, include: { revisions: { take: 1 } } });
    assert.equal((await call(`/policies/${terms.id}/revisions/${terms.revisions[0].id}`, { cookie: admin })).status, 200);
    assert.equal((await call(`/policies/${terms.id}`, { cookie: admin })).status, 200);
    assert.equal((await call('/api/policies', { cookie: admin, json: { title: 'Cross site', slug: `x-${uid()}` }, origin: 'https://evil.example' })).status, 403);
  });

  test('admin changes to users, products and orders are written to the audit log', async () => {
    const name = `Audited Pan ${uid()}`;
    const p = await call('/api/products', { cookie: admin, json: { name, priceAmount: '100', status: 'DRAFT', stockQuantity: 1 } });
    await call(`/api/products/${p.body.data.id}`, { cookie: admin, method: 'DELETE' });
    const entries = await prisma.adminAuditLog.findMany({ where: { entityType: 'Product', entityId: p.body.data.id } });
    assert.deepEqual(entries.map((e) => e.action).sort(), ['product.create', 'product.delete']);
    const log = await call('/api/audit?entityType=Product', { cookie: admin });
    assert.equal(log.status, 200);
    assert.ok(log.body.data.items.some((e: { summary: string }) => e.summary.includes(name)));
    assert.ok(log.body.data.items.every((e: { summary: string }) => !/password-123|Passw0rd/i.test(e.summary)));
  });
});

describe('cookie consent', () => {
  test('first visit must be asked; accept, choose, withdraw; stored with timestamps and no personal data', async () => {
    const first = await sf('/api/consent');
    assert.equal(first.status, 200);
    assert.equal(first.body.data.needsPrompt, true);
    assert.equal(first.body.data.current, null);
    assert.ok(first.body.data.settings.bannerText.length > 10);

    const accept = await sf('/api/consent', { json: { action: 'ACCEPT_ALL' } });
    assert.equal(accept.status, 200);
    const value = consentCookie(accept.setCookie)!;
    assert.match(decodeURIComponent(value), /^1\.[\w-]+\.\d+\.111\.\d+\.\d+$/);
    assert.doesNotMatch(accept.setCookie, /HttpOnly/i);
    assert.match(accept.setCookie, /Max-Age=\d+/);
    const consentId = decodeURIComponent(value).split('.')[1];
    const rows = await prisma.cookieConsent.findMany({ where: { consentId } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].action, 'ACCEPT_ALL');
    assert.ok(rows[0].expiresAt > rows[0].createdAt);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['action', 'analytics', 'consentId', 'consentVersion', 'createdAt', 'expiresAt', 'functional', 'id', 'marketing']);

    const cookie = `fk_consent=${value}`;
    const again = await sf('/api/consent', { cookie });
    assert.equal(again.body.data.needsPrompt, false);
    assert.equal(again.body.data.current.marketing, true);

    const custom = await sf('/api/consent', { cookie, json: { action: 'CUSTOM', functional: true, analytics: false, marketing: false } });
    const customValue = decodeURIComponent(consentCookie(custom.setCookie)!);
    assert.match(customValue, /\.100\./);
    assert.equal(customValue.split('.')[1], consentId, 'same anonymous id across decisions');

    const withdraw = await sf('/api/consent', { cookie: `fk_consent=${consentCookie(custom.setCookie)}`, json: { action: 'WITHDRAW', functional: true } });
    assert.match(decodeURIComponent(consentCookie(withdraw.setCookie)!), /\.000\./, 'withdrawing turns every optional category off');
    assert.deepEqual((await prisma.cookieConsent.findMany({ where: { consentId }, orderBy: { createdAt: 'asc' } })).map((r) => r.action), ['ACCEPT_ALL', 'CUSTOM', 'WITHDRAW']);

    const reject = await sf('/api/consent', { json: { action: 'REJECT_NON_ESSENTIAL', analytics: true } });
    assert.match(decodeURIComponent(consentCookie(reject.setCookie)!), /\.000\./);
  });

  test('invalid, cross-site and expired choices', async () => {
    assert.equal((await sf('/api/consent', { json: { action: 'MAYBE' } })).status, 400);
    assert.equal((await sf('/api/consent', { json: { action: 'ACCEPT_ALL' }, origin: 'https://evil.example' })).status, 403);
    const past = Math.floor(Date.now() / 1000) - 10;
    const expired = await sf('/api/consent', { cookie: `fk_consent=1.0123456789abcdef0123.1.111.${past - 100}.${past}` });
    assert.equal(expired.body.data.needsPrompt, true);
    assert.equal((await sf('/api/consent', { cookie: 'fk_consent=garbage' })).body.data.needsPrompt, true);
  });

  test('admin settings: history kept, a material change asks everyone again; permissions enforced', async () => {
    const accept = await sf('/api/consent', { json: { action: 'ACCEPT_ALL' } });
    const cookie = `fk_consent=${consentCookie(accept.setCookie)}`;
    const cur = (await call('/api/cookies/settings', { cookie: admin })).body.data.current;
    const base = { bannerText: cur.bannerText, necessaryText: cur.necessaryText, functionalText: cur.functionalText, analyticsText: cur.analyticsText, marketingText: cur.marketingText, consentDurationDays: cur.consentDurationDays };

    const minor = await call('/api/cookies/settings', { cookie: admin, method: 'PUT', json: { ...base, functionalText: `${base.functionalText} (wording)`, materialChange: false } });
    assert.equal(minor.status, 200);
    assert.equal(minor.body.data.version, cur.version + 1);
    assert.equal(minor.body.data.consentVersion, cur.consentVersion);
    assert.equal((await sf('/api/consent', { cookie })).body.data.needsPrompt, false);
    assert.match((await sf('/api/consent')).body.data.settings.functionalText, /\(wording\)/);

    const major = await call('/api/cookies/settings', { cookie: admin, method: 'PUT', json: { ...base, materialChange: true, changeNote: 'New tool' } });
    assert.equal(major.body.data.consentVersion, cur.consentVersion + 1);
    assert.equal((await sf('/api/consent', { cookie })).body.data.needsPrompt, true, 're-prompt after a material change');

    assert.equal((await call('/api/cookies/settings', { cookie: admin, method: 'PUT', json: { ...base, consentDurationDays: 5 } })).status, 400);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/cookies/settings', { cookie: pm, method: 'PUT', json: base })).status, 403);

    const history = (await call('/api/cookies/settings', { cookie: admin })).body.data.history;
    assert.ok(history.length >= 3);
    const consents = await call('/api/cookies/consents', { cookie: admin });
    assert.equal(consents.status, 200);
    assert.ok(consents.body.data.stats.total >= 1);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityType: 'CookieSettings', action: 'cookies.settings' } }));
  });

  test('banner and footer settings link are on every page; policy index lists all policies', async () => {
    const home = await sf('/');
    assert.match(home.body, /Cookie settings/);
    assert.match(home.body, /href="\/policies\/cancellation"/);
    const index = await sf('/policies');
    for (const s of REQUIRED) assert.match(index.body, new RegExp(`href="/policies/${s}"`));
  });
});
