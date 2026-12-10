import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

/**
 * Admin → API & Integrations, expanded settings: SMTP configuration with real delivery from both apps,
 * Turnstile and CJ on/off switches, supplier/reseller and courier credentials, exchange-rate status.
 * Email goes to the local SMTP mock (scripts/smtp-mock.mjs), which stores every accepted message.
 */
const MAIL_DIR = process.env.SMTP_MOCK_DIR!;
const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;
const secrets: string[] = [];

type Mail = { to: string[]; headers: Record<string, string> };
const decodeWord = (v: string) => v.replace(/(\?=)\s+(?==\?UTF-8\?B\?)/gi, '$1').replace(/=\?UTF-8\?B\?([^?]+)\?=/gi, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
function allMail(): Mail[] {
  return fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const { to, data } = JSON.parse(fs.readFileSync(path.join(MAIL_DIR, f), 'utf8')) as { to: string[]; data: string };
    const headers: Record<string, string> = {};
    for (const line of data.split('\r\n\r\n')[0].replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
      const i = line.indexOf(':');
      headers[line.slice(0, i).toLowerCase()] = decodeWord(line.slice(i + 1).trim());
    }
    return { to, headers };
  });
}
async function waitForMail(match: (m: Mail) => boolean, label: string): Promise<Mail> {
  for (let i = 0; i < 80; i++) {
    const m = allMail().find(match);
    if (m) return m;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`No email received: ${label}`);
}
const sf = (p: string, json?: unknown, token = TURNSTILE_TEST_TOKEN) => fetch(`${STOREFRONT_URL}${p}`, {
  method: json === undefined ? 'GET' : 'POST',
  headers: { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(token ? { 'x-turnstile-token': token } : {}), ...(json === undefined ? {} : { 'content-type': 'application/json', origin: SF_ORIGIN }) },
  body: json === undefined ? undefined : JSON.stringify(json),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const save = (body: Record<string, unknown>) => {
  if (typeof body.value === 'string' && body.secret) secrets.push(body.value);
  const { secret: _s, ...rest } = body;
  return call('/api/integrations/credentials', { cookie: admin, json: { serviceName: '', category: 'OTHER', type: 'SMTP', environment: 'PRODUCTION', ...rest } });
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STOREFRONT_REFRESH_MS = 6000; // CREDENTIALS_REFRESH_SECONDS=5 in tests

before(async () => { ({ cookie: admin } = await loginAs('ADMIN')); });
after(async () => {
  await prisma.integrationCredential.deleteMany({ where: { provider: { in: ['smtp', 'turnstile', 'cj'] } } });
  await prisma.storeSetting.deleteMany({ where: { key: 'integrations.switches' } });
  await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'cj', environment: 'PRODUCTION' } });
  await prisma.$disconnect();
});

describe('API & Integrations: SMTP settings, switches, suppliers and couriers', () => {
  test('SMTP settings saved in Admin: validated, shown (secrets masked), tested, and used for real delivery by Admin and Storefront', async () => {
    const port = process.env.SMTP_MOCK_PORT ?? '3195';
    const fromName = `Flicker Admin Mail ${uid()}`;
    try {
      // Malformed values are refused field by field.
      assert.equal((await save({ provider: 'smtp', name: 'HOST', value: 'https://smtp.resend.com' })).status, 400);
      assert.equal((await save({ provider: 'smtp', name: 'PORT', value: '99999' })).status, 400);
      assert.equal((await save({ provider: 'smtp', name: 'SECURE', value: 'yes' })).status, 400);
      assert.equal((await save({ provider: 'smtp', name: 'FROM_EMAIL', value: 'not-an-address' })).status, 400);

      for (const [name, value, secret] of [['HOST', '127.0.0.1'], ['PORT', port], ['SECURE', 'false'], ['USERNAME', process.env.SMTP_USER!, true], ['PASSWORD', process.env.SMTP_PASSWORD!, true], ['FROM_NAME', fromName], ['FROM_EMAIL', 'hello@qch.fyi'], ['REPLY_TO', 'care@qch.fyi']] as const) {
        const r = await save({ provider: 'smtp', name, value, secret });
        assert.equal(r.status, 201, `${name}: ${JSON.stringify(r.body)}`);
      }
      assert.equal((await save({ provider: 'smtp', name: 'HOST', value: '127.0.0.1' })).status, 409, 'no duplicate settings');

      const list = (await call('/api/integrations/credentials', { cookie: admin })).body.data as { id: string; provider: string; name: string; masked: string; visible: boolean; category: string }[];
      const byName = (n: string) => list.find((c) => c.provider === 'smtp' && c.name === n)!;
      assert.equal(byName('HOST').masked, '127.0.0.1');
      assert.equal(byName('FROM_EMAIL').masked, 'hello@qch.fyi');
      assert.equal(byName('FROM_NAME').masked, fromName);
      assert.equal(byName('HOST').category, 'EMAIL');
      assert.match(byName('PASSWORD').masked, /^••••••••/);
      assert.equal(byName('PASSWORD').visible, false);
      const page = String((await call('/integrations', { cookie: admin })).body);
      assert.match(page, /hello@qch\.fyi/);
      assert.match(page, /SMTP_REPLY_TO/);
      for (const s of secrets) {
        assert.ok(!JSON.stringify(list).includes(s), 'API never returns secrets');
        assert.ok(!page.includes(s), 'page never contains secrets');
      }

      // Test connection: real SMTP login with exactly these values; no email sent.
      const t = await call('/api/integrations/test', { cookie: admin, json: { provider: 'smtp', environment: 'PRODUCTION' } });
      assert.equal(t.body.data.ok, true, t.body.data.message);
      assert.match(t.body.data.message, /No email was sent/);

      // Delivery from the Admin: the sender identity comes from the saved settings.
      const to = `smtp-check-${uid()}@example.test`;
      const sent = await call('/api/integrations/test-email', { cookie: admin, json: { to } });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      const mail = await waitForMail((m) => m.to.includes(to), 'Admin test email');
      assert.match(mail.headers.from, new RegExp(`${fromName}.*<hello@qch\\.fyi>`));
      assert.match(mail.headers['reply-to'], /care@qch\.fyi/);
      assert.equal((await call('/api/integrations/test-email', { cookie: admin, json: { to: 'nope' } })).status, 400);

      // Delivery from the Storefront (password reset) uses the same saved settings after its refresh.
      await pause(STOREFRONT_REFRESH_MS);
      const email = `sf-smtp-${uid()}@example.test`;
      assert.equal((await sf('/api/account/register', { firstName: 'Ada', lastName: 'Eze', email, password: 'a-long-password-123' })).status, 201);
      assert.equal((await sf('/api/account/forgot', { email })).status, 202);
      const reset = await waitForMail((m) => m.to.includes(email) && /Reset your/.test(m.headers.subject), 'Storefront reset email');
      assert.match(reset.headers.from, new RegExp(`${fromName}.*<hello@qch\\.fyi>`));

      // Editable: changing a visible setting takes effect at once in the Admin.
      const renamed = `Flicker Renamed ${uid()}`;
      const ch = await call(`/api/integrations/credentials/${list.find((c) => c.provider === 'smtp' && c.name === 'FROM_NAME')!.id}`, { cookie: admin, method: 'PUT', json: { value: renamed } });
      assert.equal(ch.body.data.masked, renamed);
      const to2 = `smtp-check-${uid()}@example.test`;
      assert.equal((await call('/api/integrations/test-email', { cookie: admin, json: { to: to2 } })).status, 200);
      assert.match((await waitForMail((m) => m.to.includes(to2), 'after rename')).headers.from, new RegExp(renamed));

      // Wrong password: Test connection reports the server's refusal.
      await call(`/api/integrations/credentials/${list.find((c) => c.provider === 'smtp' && c.name === 'PASSWORD')!.id}`, { cookie: admin, method: 'PUT', json: { value: `wrong-${uid()}${uid()}` } });
      const bad = await call('/api/integrations/test', { cookie: admin, json: { provider: 'smtp', environment: 'PRODUCTION' } });
      assert.equal(bad.body.data.ok, false);
      assert.match(bad.body.data.message, /535/);
    } finally {
      await prisma.integrationCredential.deleteMany({ where: { provider: 'smtp' } });
      await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'cj', environment: 'TEST' } });
      await call('/api/integrations/environment', { cookie: admin, method: 'PUT', json: { provider: 'cj', environment: 'PRODUCTION' } });
    }
  });

  test('Turnstile can be switched off and on in the Admin; both apps follow; only Admin roles may switch', async () => {
    const { cookie: support } = await loginAs('SUPPORT_STAFF');
    assert.equal((await call('/api/integrations/switch', { cookie: support, method: 'PUT', json: { provider: 'turnstile', enabled: false } })).status, 403);
    assert.equal((await call('/api/integrations/switch', { cookie: admin, method: 'PUT', json: { provider: 'mpgs', enabled: false } })).status, 409, 'not switchable');
    const siteKey = async () => (await sf('/api/security/turnstile')).body?.data?.siteKey ?? null;
    assert.ok(await siteKey(), 'on by default');
    const loginNoToken = () => sf('/api/account/login', { email: `nobody-${uid()}@example.test`, password: 'wrong-password-123' }, '');
    assert.equal((await loginNoToken()).status, 400, 'challenge required while on');
    try {
      assert.equal((await call('/api/integrations/switch', { cookie: admin, method: 'PUT', json: { provider: 'turnstile', enabled: false } })).status, 200);
      assert.equal((await call('/api/auth/turnstile')).body.data.siteKey, null, 'Admin sign-in no longer shows the challenge');
      await pause(STOREFRONT_REFRESH_MS);
      assert.equal(await siteKey(), null, 'Storefront forms no longer show the challenge');
      assert.equal((await loginNoToken()).status, 401, 'no challenge: the request reaches the password check');
      assert.match(String((await call('/integrations', { cookie: admin })).body), /data-status="SWITCHED_OFF"/);
    } finally {
      assert.equal((await call('/api/integrations/switch', { cookie: admin, method: 'PUT', json: { provider: 'turnstile', enabled: true } })).status, 200);
    }
    await pause(STOREFRONT_REFRESH_MS);
    assert.ok(await siteKey(), 'back on');
    assert.equal((await loginNoToken()).status, 400);
    const audit = await prisma.adminAuditLog.findMany({ where: { action: 'integration.switch', entityId: 'turnstile' }, orderBy: { createdAt: 'asc' } });
    assert.deepEqual(audit.slice(-2).map((a: { summary: string }) => a.summary), ['Cloudflare Turnstile switched off.', 'Cloudflare Turnstile switched on.']);
  });

  test('CJdropshipping can be switched off (no CJ calls) and back on', async () => {
    try {
      assert.equal((await call('/api/integrations/switch', { cookie: admin, method: 'PUT', json: { provider: 'cj', enabled: false } })).status, 200);
      const r = await call('/api/cj/test', { cookie: admin, json: {} });
      assert.equal(r.body.data.ok, false);
      assert.match(r.body.data.error, /switched off/);
    } finally {
      await call('/api/integrations/switch', { cookie: admin, method: 'PUT', json: { provider: 'cj', enabled: true } });
    }
    assert.doesNotMatch(JSON.stringify((await call('/api/cj/test', { cookie: admin, json: {} })).body), /switched off/);
  });

  test('resellers and couriers: managed on the page, with their own encrypted API credentials', async () => {
    const supName = `Reseller ${uid()}`;
    const sup = await call('/api/suppliers', { cookie: admin, json: { name: supName, isActive: true } });
    assert.equal(sup.status, 201, JSON.stringify(sup.body));
    const courName = `Courier ${uid()}`;
    const cour = await call('/api/shipping/couriers', { cookie: admin, json: { name: courName, scope: 'DOMESTIC', isActive: true } });
    assert.equal(cour.status, 201, JSON.stringify(cour.body));

    const key = `sup-key-${uid()}${uid()}`;
    const c1 = await save({ provider: `supplier:${sup.body.data.id}`, name: 'api key', type: 'API_KEY', value: key, secret: true });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    assert.deepEqual([c1.body.data.serviceName, c1.body.data.category, c1.body.data.name, c1.body.data.linkedTo?.kind], [supName, 'SUPPLIER', 'API_KEY', 'supplier']);
    assert.ok(!JSON.stringify(c1.body).includes(key));
    const c2 = await save({ provider: `courier:${cour.body.data.id}`, name: 'TRACKING_TOKEN', type: 'API_KEY', value: `courier-${uid()}${uid()}`, secret: true });
    assert.equal(c2.status, 201, JSON.stringify(c2.body));
    assert.deepEqual([c2.body.data.serviceName, c2.body.data.category], [courName, 'SHIPPING']);
    assert.equal((await save({ provider: 'supplier:does-not-exist', name: 'API_KEY', type: 'API_KEY', value: 'x'.repeat(20) })).status, 400);
    assert.equal((await save({ provider: 'other', serviceName: supName, category: 'SUPPLIER', name: 'API_KEY', type: 'API_KEY', value: 'y'.repeat(20) })).status, 400, 'a supplier is chosen as a supplier, not as Other');
    assert.equal((await call('/api/integrations/test', { cookie: admin, json: { provider: `supplier:${sup.body.data.id}`, environment: 'PRODUCTION' } })).status, 400, 'no invented connection test');

    // Disable the reseller with the existing supplier form API; the page reflects it.
    assert.equal((await call(`/api/suppliers/${sup.body.data.id}`, { cookie: admin, method: 'PATCH', json: { name: supName, isActive: false } })).status, 200);
    const page = String((await call('/integrations', { cookie: admin })).body);
    const supCard = page.slice(page.indexOf(`data-supplier="${supName}"`), page.indexOf(`data-supplier="${supName}"`) + 1500);
    assert.match(supCard, /Disabled/);
    assert.match(supCard, /1 credential\(s\) saved/);
    assert.match(page, new RegExp(`data-courier="${courName}"`));
    assert.match(page, /data-supplier="CJdropshipping"|Resellers and suppliers/);
    assert.match(page, /data-testid="exchange-rates"/);
    assert.ok(!page.includes(key));
    await prisma.integrationCredential.deleteMany({ where: { id: { in: [c1.body.data.id, c2.body.data.id] } } });
  });
});
