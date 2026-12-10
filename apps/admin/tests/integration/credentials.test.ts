import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

/**
 * Admin → API & Integrations. Connection tests make real HTTP/SMTP requests to the local stand-ins
 * started by scripts/test-integration.sh (Turnstile Siteverify, SMTP) or here (CJ auth, MPGS).
 */
const TURNSTILE_PASS_SECRET = '1x0000000000000000000000000000000AA';
const CJ_GOOD_KEY = 'CJ-credential-test-good-key-0001';
const MPGS_PASSWORD = 'mpgs-credential-test-password';
let admin: string;
let superAdmin: string;
let mocks: Server[] = [];
const plaintexts: string[] = [];

function mock(port: number, handler: (req: import('node:http').IncomingMessage, body: string, res: import('node:http').ServerResponse) => void) {
  const s = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => handler(req, b, res)); });
  mocks.push(s);
  return new Promise<void>((r) => s.listen(port, '127.0.0.1', r));
}

const create = (cookie: string, body: Record<string, unknown>) => {
  if (typeof body.value === 'string') plaintexts.push(body.value);
  return call('/api/integrations/credentials', { cookie, json: { serviceName: '', category: 'OTHER', type: 'API_KEY', environment: 'TEST', ...body } });
};
const testConn = (provider: string, environment = 'TEST') => call('/api/integrations/test', { cookie: admin, json: { provider, environment } });

/** Any change through the Admin API refreshes the servers' credentials; switching an environment back and forth is harmless. */
async function refreshViaAdmin() {
  await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'cj', environment: 'TEST' } });
  await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'cj', environment: 'PRODUCTION' } });
  await new Promise((r) => setTimeout(r, 6000)); // Storefront refresh interval in tests (5 s)
}

function assertNoPlaintext(text: string, where: string) {
  for (const p of plaintexts) assert.ok(!text.includes(p), `${where} must not contain a saved value`);
}

before(async () => {
  ({ cookie: admin } = await loginAs('ADMIN'));
  ({ cookie: superAdmin } = await loginAs('SUPER_ADMIN'));
  // CJ authentication endpoint stand-in.
  await mock(Number(process.env.CJ_MOCK_PORT ?? 3197), (req, body, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api2.0/v1/authentication/getAccessToken') {
      const ok = JSON.parse(body || '{}').apiKey === CJ_GOOD_KEY;
      return res.end(JSON.stringify(ok ? { code: 200, result: true, message: 'Success', data: { accessToken: 'tok', accessTokenExpiryDate: '2027-06-01T00:00:00+08:00' } } : { code: 1601000, result: false, message: 'User not find', data: null }));
    }
    res.end(JSON.stringify({ code: 404, result: false, message: 'not found' }));
  });
  // MPGS stand-in: wrong credentials → 401; valid ones → "order not found" (400 INVALID_REQUEST).
  await mock(Number(process.env.MPGS_MOCK_PORT ?? 3198), (req, _b, res) => {
    res.setHeader('content-type', 'application/json');
    const expected = `Basic ${Buffer.from(`merchant.TESTCREDMERCHANT:${MPGS_PASSWORD}`).toString('base64')}`;
    if (req.headers.authorization !== expected) { res.statusCode = 401; return res.end(JSON.stringify({ result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Invalid credentials.' } })); }
    res.statusCode = 400;
    res.end(JSON.stringify({ result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Unable to find order.' } }));
  });
});
after(async () => {
  await Promise.all(mocks.map((s) => new Promise<void>((r) => s.close(() => r()))));
  mocks = [];
  await prisma.$disconnect();
});

describe('API & Integrations: encrypted credentials', () => {
  test('only Admin and Super Admin can manage credentials', async () => {
    for (const role of ['SUPPORT_STAFF', 'PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER'] as const) {
      const { cookie } = await loginAs(role);
      assert.equal((await call('/api/integrations/credentials', { cookie })).status, 403, role);
      assert.equal((await call('/api/integrations/credentials', { cookie, json: { provider: 'cj', category: 'SUPPLIER', type: 'API_KEY', name: 'API_KEY', value: 'x'.repeat(20), environment: 'TEST' } })).status, 403, role);
      assert.equal((await call('/api/integrations/test', { cookie, json: { provider: 'cj', environment: 'TEST' } })).status, 403, role);
      assert.ok([302, 303, 307].includes((await call('/integrations', { cookie })).status), `${role} page redirected`);
    }
    assert.equal((await call('/api/integrations/credentials')).status, 401);
    assert.equal((await call('/api/integrations/credentials', { cookie: admin })).status, 200);
    assert.equal((await call('/api/integrations/credentials', { cookie: superAdmin })).status, 200);
  });

  after(async () => {
    await prisma.integrationCredential.deleteMany({});
    await refreshViaAdmin();
  });

  test('save → encrypted at rest, masked everywhere; duplicates refused; Test connection verifies with the provider; replace resets the status', async () => {
    const wrong = `wrong-turnstile-secret-${uid()}${uid()}`;
    const r = await create(admin, { provider: 'turnstile', name: 'SECRET_KEY', value: wrong, description: 'Staging widget' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const c = r.body.data;
    assert.equal(c.status, 'CONFIGURED', 'saving never means connected');
    assert.equal(c.category, 'SECURITY');
    assert.equal(c.type, 'SECRET_KEY');
    assert.equal(c.masked, `••••••••${wrong.slice(-4)}`);
    assertNoPlaintext(JSON.stringify(r.body), 'create response');

    const row = await prisma.integrationCredential.findUniqueOrThrow({ where: { id: c.id } });
    assert.ok(!JSON.stringify(row).includes(wrong), 'database stores ciphertext only');
    assert.equal(row.hint, wrong.slice(-4));

    assert.equal((await create(admin, { provider: 'turnstile', name: 'SECRET_KEY', value: 'another-value-123456789' })).status, 409, 'duplicate refused');

    // The site key is public (it is sent to browsers), so it is not added to the secret values checked below.
    const site = await call('/api/integrations/credentials', { cookie: admin, json: { provider: 'turnstile', serviceName: '', category: 'SECURITY', type: 'API_KEY', name: 'SITE_KEY', value: '1x00000000000000000000AA', environment: 'TEST' } });
    assert.equal(site.status, 201, JSON.stringify(site.body));
    const failed = await testConn('turnstile');
    assert.equal(failed.status, 200);
    assert.equal(failed.body.data.ok, false);
    assert.match(failed.body.data.message, /rejected the secret key/);
    let listed = (await call('/api/integrations/credentials', { cookie: admin })).body.data.find((x: { id: string }) => x.id === c.id);
    assert.equal(listed.status, 'FAILED');

    const rep = await call(`/api/integrations/credentials/${c.id}`, { cookie: admin, method: 'PUT', json: { value: TURNSTILE_PASS_SECRET } });
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    assert.equal(rep.body.data.status, 'CONFIGURED', 'a new value needs a new test');
    assert.equal(rep.body.data.masked, '••••••••00AA');
    const ok = await testConn('turnstile');
    assert.equal(ok.body.data.ok, true, ok.body.data.message);
    listed = (await call('/api/integrations/credentials', { cookie: admin })).body.data.find((x: { id: string }) => x.id === c.id);
    assert.equal(listed.status, 'CONNECTED');
    assert.match(listed.statusNote, /Not in use: Cloudflare Turnstile currently uses Production/);

    const all = await call('/api/integrations/credentials', { cookie: admin });
    assertNoPlaintext(JSON.stringify(all.body), 'list response');
    const page = await call('/integrations', { cookie: admin });
    assert.equal(page.status, 200);
    const html = String(page.body);
    assert.match(html, /API &amp; Integrations/);
    assert.match(html, /Add a Credential/);
    assert.match(html, /Encryption: on/);
    assert.match(html, /••••••••00AA/);
    assertNoPlaintext(html, 'page');
    assert.ok(!html.includes(TURNSTILE_PASS_SECRET));

    const audit = await prisma.adminAuditLog.findMany({ where: { entityId: { in: [c.id, 'turnstile'] } } });
    assert.ok(audit.some((a) => a.action === 'credential.create') && audit.some((a) => a.action === 'credential.replace') && audit.some((a) => a.action === 'credential.test'));
    assertNoPlaintext(JSON.stringify(audit), 'audit log');
    assert.ok(!JSON.stringify(audit).includes(TURNSTILE_PASS_SECRET));

    const del = await call(`/api/integrations/credentials/${c.id}`, { cookie: admin, method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(await prisma.integrationCredential.count({ where: { id: c.id } }), 0);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'credential.delete', entityId: c.id } }));
  });

  test('CJ, MPGS (test only), Resend and SMTP connection tests report the real provider answer', async () => {
    try {
    const cjBad = await create(admin, { provider: 'cj', name: 'API_KEY', value: `CJ-bad-key-${uid()}${uid()}` });
    assert.equal(cjBad.status, 201);
    let t = await testConn('cj');
    assert.equal(t.body.data.ok, false);
    assert.match(t.body.data.message, /User not find/);
    await call(`/api/integrations/credentials/${cjBad.body.data.id}`, { cookie: admin, method: 'PUT', json: { value: CJ_GOOD_KEY } });
    plaintexts.push(CJ_GOOD_KEY);
    t = await testConn('cj');
    assert.equal(t.body.data.ok, true, t.body.data.message);
    assert.match(t.body.data.message, /accepted the API key/);

    assert.equal((await create(admin, { provider: 'mpgs', name: 'MERCHANT_ID', value: 'LIVEMERCHANT01' })).status, 400, 'only TEST merchant IDs');
    assert.equal((await create(admin, { provider: 'mpgs', name: 'MERCHANT_ID', value: 'TESTCREDMERCHANT' })).status, 201);
    assert.equal((await create(admin, { provider: 'mpgs', name: 'API_PASSWORD', value: 'wrong-password-123' })).status, 201);
    t = await testConn('mpgs');
    assert.equal(t.body.data.ok, false);
    assert.match(t.body.data.message, /refused the merchant ID or API password \(HTTP 401/);
    const pw = await prisma.integrationCredential.findFirstOrThrow({ where: { provider: 'mpgs', name: 'API_PASSWORD', environment: 'TEST' } });
    await call(`/api/integrations/credentials/${pw.id}`, { cookie: admin, method: 'PUT', json: { value: MPGS_PASSWORD } });
    plaintexts.push(MPGS_PASSWORD);
    t = await testConn('mpgs');
    assert.equal(t.body.data.ok, true, t.body.data.message);
    assert.equal((await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'mpgs', environment: 'PRODUCTION' } })).status, 409, 'MPGS stays in test mode');
    const prod = await create(admin, { provider: 'mpgs', name: 'MERCHANT_ID', value: 'LIVEMERCHANT0001', environment: 'PRODUCTION' });
    assert.equal(prod.status, 201, 'production credentials can be stored…');
    assert.equal(prod.body.data.status, 'INACTIVE', '…but are never used');
    assert.match((await testConn('mpgs', 'PRODUCTION')).body.data.message, /not tested or used: live payments are not approved/);

    // Resend: real SMTP login against the mock; Resend's login name "resend" is refused by the mock.
    assert.equal((await create(admin, { provider: 'resend', name: 'API_KEY', value: 'not-a-resend-key' })).status, 400);
    assert.equal((await create(admin, { provider: 'resend', name: 'API_KEY', value: `re_${uid()}${uid()}abc` })).status, 201);
    t = await testConn('resend');
    assert.equal(t.body.data.ok, false);
    assert.match(t.body.data.message, /login refused: 535/);

    // SMTP email card configured for Resend SMTP (smtp.resend.com is redirected to the local mock in tests,
    // which requires its own login): connected, and no email is sent.
    t = await testConn('smtp');
    assert.equal(t.body.data.ok, false);
    assert.match(t.body.data.message, /Missing: SMTP server/, 'Test environment has no SMTP settings yet');
    for (const [name, value] of [['HOST', 'smtp.resend.com'], ['PORT', '465'], ['SECURE', 'true'], ['FROM_EMAIL', 'orders@qch.fyi']]) {
      assert.equal((await call('/api/integrations/credentials', { cookie: admin, json: { provider: 'smtp', serviceName: '', category: 'EMAIL', type: 'SMTP', environment: 'TEST', name, value } })).status, 201, name);
    }
    await create(admin, { provider: 'smtp', name: 'USERNAME', value: process.env.SMTP_USER! });
    await create(admin, { provider: 'smtp', name: 'PASSWORD', value: process.env.SMTP_PASSWORD! });
    t = await testConn('smtp');
    assert.equal(t.body.data.ok, true, t.body.data.message);
    assert.match(t.body.data.message, /logged in\. No email was sent/);
    assertNoPlaintext(JSON.stringify(t.body), 'test response');

    const overview = String((await call('/integrations', { cookie: admin })).body);
    assertNoPlaintext(overview, 'page after tests');

    // Missing credentials are identified; a custom service can be stored but has no automatic test.
    const courier = await create(admin, { provider: 'other', serviceName: `GIG Logistics ${uid()}`, category: 'SHIPPING', type: 'API_KEY', name: 'api key', value: `gig-${uid()}${uid()}` });
    assert.equal(courier.status, 201, JSON.stringify(courier.body));
    assert.equal(courier.body.data.name, 'API_KEY');
    assert.equal(courier.body.data.category, 'SHIPPING');
    assert.equal(courier.body.data.status, 'CONFIGURED');
    assert.equal((await testConn(courier.body.data.provider)).status, 400);
    const edit = await call(`/api/integrations/credentials/${courier.body.data.id}`, { cookie: admin, method: 'PATCH', json: { isActive: false, description: 'Not live yet' } });
    assert.equal(edit.body.data.status, 'INACTIVE');
    assert.equal(edit.body.data.description, 'Not live yet');

    } finally {
      // Saved MPGS test credentials are used at once (MPGS always uses Test), so never leave them behind.
      await prisma.integrationCredential.deleteMany({ where: { OR: [{ provider: { in: ['cj', 'mpgs', 'resend', 'smtp'] } }, { category: 'SHIPPING' }] } });
      await refreshViaAdmin();
    }
  });

  test('a credential saved in Admin is used by the Storefront (Turnstile secret, within the refresh interval)', async () => {
    const sfLogin = () => fetch(`${STOREFRONT_URL}/api/account/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(STOREFRONT_URL).origin, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, 'x-forwarded-for': `10.8.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email: `nobody-${uid()}@example.test`, password: 'wrong-password-123' }),
    }).then((r) => r.status);
    const until = async (want: (s: number) => boolean) => {
      for (let i = 0; i < 40; i++) { const s = await sfLogin(); if (want(s)) return s; await new Promise((r) => setTimeout(r, 300)); }
      return sfLogin();
    };
    assert.equal(await sfLogin(), 401, 'baseline: Turnstile passes, bad password');
    const bad = await create(superAdmin, { provider: 'turnstile', name: 'SECRET_KEY', value: `rotated-wrong-secret-${uid()}${uid()}`, environment: 'PRODUCTION' });
    assert.equal(bad.status, 201);
    try {
      assert.notEqual(await until((s) => s !== 401), 401, 'the Storefront now uses the saved (wrong) secret and fails closed');
    } finally {
      await call(`/api/integrations/credentials/${bad.body.data.id}`, { cookie: superAdmin, method: 'DELETE' });
    }
    assert.equal(await until((s) => s === 401), 401, 'after deleting it, the Coolify variable is used again');
  });
});
