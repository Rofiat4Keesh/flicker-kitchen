import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, createAdmin, loginAs, PASSWORD, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

// The servers run with Cloudflare's published TEST keys and a local mock Siteverify (see scripts/test-integration.sh).
async function sf(path: string, json: unknown, token?: string | null, cookie?: string) {
  const headers: Record<string, string> = { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', origin: STOREFRONT_URL, 'x-forwarded-for': `10.5.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
  if (token) headers['x-turnstile-token'] = token;
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(json) });
  return { status: res.status, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0], body: await res.json().catch(() => ({})) };
}

test('Turnstile: site keys are published to both apps (never the secret)', async () => {
  const s = await (await fetch(`${STOREFRONT_URL}/api/security/turnstile`)).json();
  assert.equal(s.data.siteKey, '1x00000000000000000000AA');
  const a = await call('/api/auth/turnstile');
  assert.equal(a.status, 200);
  assert.equal((a.body as { data: { siteKey: string } }).data.siteKey, '1x00000000000000000000AA');
  assert.ok(!JSON.stringify(s).includes('1x0000000000000000000000000000000AA'));
  assert.ok(!JSON.stringify(a.body).includes('1x0000000000000000000000000000000AA'));
});

test('Turnstile: Storefront forms refuse missing or invalid tokens before doing any work', async () => {
  const email = `ts-${uid()}@flicker.test`;
  const reg = { firstName: 'Tess', lastName: 'Tile', email, phone: '08030000000', password: 'turnstile-pass-123' };
  for (const [path, body] of [
    ['/api/account/register', reg],
    ['/api/account/login', { email, password: 'x' }],
    ['/api/account/reset', { token: 'x'.repeat(40), password: 'whatever-123' }],
    ['/api/track', { orderNumber: 'FK-NOPE', email }],
    ['/api/checkout', { items: [] }],
  ] as const) {
    const missing = await sf(path, body, null);
    assert.equal(missing.status, 400, `${path} without token`);
    assert.match(missing.body.error, /security check/i);
    const bad = await sf(path, body, 'not-a-real-token');
    assert.equal(bad.status, 400, `${path} with bad token`);
  }
  // Nothing was created by the refused registration.
  const ok = await sf('/api/account/register', reg, TURNSTILE_TEST_TOKEN);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  // Reviews need a signed-in customer first, then a valid security check.
  const review = { productId: 'x', rating: 5, body: 'Great pan' };
  assert.equal((await sf('/api/reviews', review, null)).status, 401);
  assert.equal((await sf('/api/reviews', review, null, ok.cookie)).status, 400);
  assert.equal((await sf('/api/reviews', review, 'forged', ok.cookie)).status, 400);
});

test('Turnstile: Admin login refuses missing or invalid tokens and accepts a verified one', async () => {
  const a = await createAdmin('ADMIN');
  const missing = await call('/api/auth/login', { json: { email: a.email, password: PASSWORD }, headers: { 'x-turnstile-token': '' } });
  assert.equal(missing.status, 400);
  const bad = await call('/api/auth/login', { json: { email: a.email, password: PASSWORD, turnstileToken: 'forged' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get('set-cookie'), null);
  const ok = await call('/api/auth/login', { json: { email: a.email, password: PASSWORD } });
  assert.equal(ok.status, 200);
});

test('Turnstile check (Super Admin): variables present, Cloudflare accepts the secret, no key in the answer; other roles refused', async () => {
  const { cookie } = await loginAs('SUPER_ADMIN');
  const r = await call('/api/security/turnstile-check', { cookie, method: 'POST' });
  assert.equal(r.status, 200);
  const d = (r.body as { data: { siteKey: boolean; secretKey: boolean; lookalikes: string[]; cloudflare: string } }).data;
  assert.deepEqual({ site: d.siteKey, secret: d.secretKey, cf: d.cloudflare }, { site: true, secret: true, cf: 'accepted' });
  assert.ok(!JSON.stringify(r.body).includes('1x0000000000000000000000000000000AA'));
  assert.ok(!JSON.stringify(r.body).includes('1x00000000000000000000AA'));
  const page = await call('/integrations', { cookie });
  assert.match(String(page.body), /Run Turnstile check/);
  const pm = await loginAs('PRODUCT_MANAGER');
  assert.equal((await call('/api/security/turnstile-check', { cookie: pm.cookie, method: 'POST' })).status, 403);
});

test('System health lists which variables this container received (names only, never values)', async () => {
  const { cookie } = await loginAs('SUPER_ADMIN');
  const page = await call('/system-health', { cookie });
  assert.equal(page.status, 200);
  const html = String(page.body).replace(/<!-- -->/g, '');
  assert.match(html, /data-var="CJ_API_KEY" data-set="true"/);
  assert.match(html, /data-var="TURNSTILE_SECRET_KEY" data-set="true"/);
  for (const secret of [process.env.CJ_API_KEY!, process.env.TURNSTILE_SECRET_KEY!, process.env.DATABASE_URL!]) assert.ok(!html.includes(secret), 'no variable value in the page');
});

test('the sign-in page lets Cloudflare see the site origin (Turnstile hostname check); other Admin pages keep same-origin', async () => {
  // Turnstile's challenge iframe URL carries no hostname: Cloudflare authorises the widget's hostname from the
  // Referer. "same-origin" sends none to challenges.cloudflare.com, so a key limited to this site failed.
  for (const base of [`${STOREFRONT_URL}/admin`, `http://127.0.0.1:${process.env.ADMIN_PORT ?? 3001}/admin`]) {
    const login = await fetch(`${base}/login`, { redirect: 'manual' });
    assert.equal(login.status, 200);
    assert.equal(login.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', base);
    assert.equal(login.headers.get('x-frame-options'), 'DENY');
  }
  const { cookie } = await loginAs('ADMIN');
  const products = await call('/products', { cookie });
  assert.equal(products.headers.get('referrer-policy'), 'same-origin');
});
