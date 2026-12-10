import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

/**
 * Email delivery through the local SMTP mock (scripts/smtp-mock.mjs). It requires AUTH with the test
 * credentials and stores each accepted message in SMTP_MOCK_DIR, so these tests check what a mail
 * server would actually receive: envelope, headers, sender identity and the decoded bodies.
 */
const MAIL_DIR = process.env.SMTP_MOCK_DIR!;
const SMTP_PASSWORD = process.env.SMTP_PASSWORD!;
const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
const MERCHANT = process.env.MPGS_MERCHANT_ID ?? 'TESTMOCKMERCHANT';
let admin: string;
let mpgs: Server;
const mpgsSessions = new Map<string, { amount: string; currency: string }>();

type Mail = { from: string; to: string[]; headers: Record<string, string>; text: string; html: string; raw: string };

function decodeWord(v: string) {
  return v.replace(/(\?=)\s+(?==\?UTF-8\?B\?)/gi, '$1').replace(/=\?UTF-8\?B\?([^?]+)\?=/gi, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
}

function parse(file: string): Mail {
  const { from, to, data } = JSON.parse(fs.readFileSync(file, 'utf8')) as { from: string; to: string[]; data: string };
  const [head, ...rest] = data.split('\r\n\r\n');
  const headers: Record<string, string> = {};
  for (const line of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
    const i = line.indexOf(':');
    headers[line.slice(0, i).toLowerCase()] = decodeWord(line.slice(i + 1).trim());
  }
  const body = rest.join('\r\n\r\n');
  const part = (type: string) => {
    const m = new RegExp(`Content-Type: ${type}[^\\r]*\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)`, 'i').exec(body);
    return m ? Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString('utf8') : '';
  };
  return { from, to, headers, text: part('text/plain'), html: part('text/html'), raw: data };
}

const allMail = () => fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json')).sort().map((f) => parse(path.join(MAIL_DIR, f)));

async function waitForMail(match: (m: Mail) => boolean, label: string, timeoutMs = 10_000): Promise<Mail> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const found = allMail().find(match);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`No email received: ${label}. Got: ${allMail().map((m) => `${m.to.join(',')} "${m.headers.subject}"`).join(' | ')}`);
}

async function sf(p: string, opts: { json?: unknown; headers?: Record<string, string> } = {}) {
  const post = opts.json !== undefined;
  const headers: Record<string, string> = { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, ...(opts.headers ?? {}) };
  if (post) { headers['content-type'] = 'application/json'; headers.origin = SF_ORIGIN; }
  const res = await fetch(`${STOREFRONT_URL}${p}`, { method: post ? 'POST' : 'GET', headers, body: post ? JSON.stringify(opts.json) : undefined, redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body, text };
}

/** Identity every message must carry: the brand as display name, a @qch.fyi sender, replies to support. */
function assertIdentity(m: Mail) {
  assert.equal(m.from, 'orders@qch.fyi', 'envelope sender');
  assert.equal(m.headers.from, '"Flicker Kitchen" <orders@qch.fyi>');
  assert.equal(m.headers['reply-to'], '"Flicker Kitchen" <support@qch.fyi>');
  assert.match(m.headers['message-id'], /@qch\.fyi>$/);
  assert.match(m.headers['content-type'], /multipart\/alternative/);
  assert.ok(!m.raw.includes(SMTP_PASSWORD), 'no SMTP password in any message');
  assert.ok(!/smtp-mock|mock-user/i.test(m.headers.from), 'never the hosting provider or login as sender');
}

async function placeOrder(email: string) {
  const product = (await call('/api/products', { cookie: admin, json: { name: `Mail Pan ${uid()}`, priceAmount: '9000', status: 'ACTIVE', stockQuantity: 20, weightKg: '1' } })).body.data;
  const placed = await sf('/api/checkout', { json: {
    displayCurrency: 'NGN', email, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', acceptTerms: true, idempotencyKey: randomUUID(),
    address: { fullName: 'Ada Obi', phone: '+2348012345678', line1: '5 Mail Road', city: 'Ikeja', state: 'Lagos', country: 'NG' },
    items: [{ productId: product.id, quantity: 2 }],
  } });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber }, include: { items: true } });
  return { order, token: placed.body.data.guestToken as string, product };
}

before(async () => {
  assert.ok(MAIL_DIR && fs.existsSync(MAIL_DIR), 'SMTP mock directory');
  ({ cookie: admin } = await loginAs('SUPER_ADMIN'));
  // Minimal MPGS test gateway: every payment is captured for the amount that was asked.
  mpgs = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      const send = (s: number, b: unknown) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
      const api = `/api/rest/version/100/merchant/${MERCHANT}`;
      if (req.method === 'POST' && req.url === `${api}/session`) {
        const b = JSON.parse(data);
        mpgsSessions.set(b.order.id, { amount: b.order.amount, currency: b.order.currency });
        return send(201, { result: 'SUCCESS', session: { id: `SESSION${uid()}${uid()}`, updateStatus: 'SUCCESS', version: '1' }, successIndicator: uid() });
      }
      const m = new RegExp(`^${api}/order/(.+)$`).exec(req.url ?? '');
      const s = m && mpgsSessions.get(decodeURIComponent(m[1]));
      if (req.method === 'GET' && s) return send(200, { id: decodeURIComponent(m![1]), result: 'SUCCESS', status: 'CAPTURED', amount: Number(s.amount), currency: s.currency, totalCapturedAmount: Number(s.amount), transaction: [{ result: 'SUCCESS', response: { gatewayCode: 'APPROVED' }, sourceOfFunds: { type: 'CARD' } }] });
      send(404, { result: 'ERROR' });
    });
  });
  await new Promise<void>((r) => mpgs.listen(Number(process.env.MPGS_MOCK_PORT ?? 3198), '127.0.0.1', r));
});
after(async () => {
  await new Promise<void>((r) => mpgs.close(() => r()));
  await prisma.$disconnect();
});

describe('email delivery (SMTP)', () => {
  test('order confirmation + staff alert after checkout; receipt (marked TEST) + staff alert after MPGS test payment; never duplicated', async () => {
    const email = `mail-${uid()}@example.test`;
    const { order, token } = await placeOrder(email);

    const conf = await waitForMail((m) => m.to.includes(email) && /received/.test(m.headers.subject), 'order confirmation');
    assertIdentity(conf);
    assert.equal(conf.headers.subject, `Order ${order.orderNumber} received – Flicker Kitchen`);
    assert.equal(conf.headers.to, `<${email}>`);
    assert.match(conf.text, /Hello Ada,/);
    assert.match(conf.text, /Mail Pan .* × 2/);
    assert.match(conf.text, /Total: /);
    assert.ok(conf.text.includes(`${STOREFRONT_URL}/order/${order.orderNumber}?t=${token}`), 'guest gets the private order link');
    assert.match(conf.html, /flicker-logo-light\.png/);
    assert.match(conf.html, /alt="Flicker Kitchen"/);
    assert.match(conf.text, /waiting for payment/);

    const staff = await waitForMail((m) => m.to.includes('staff-alerts@flicker.test') && m.headers.subject === `[Flicker Admin] New order ${order.orderNumber}`, 'staff new-order alert');
    assertIdentity(staff);
    assert.ok(staff.text.includes(`${STOREFRONT_URL}/admin/orders/${order.id}`));

    // MPGS test payment → receipt.
    const init = await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(init.status, 200, JSON.stringify(init.body));
    const ret = await fetch(`${STOREFRONT_URL}/payments/mpgs/return?ref=${init.body.data.reference}`, { redirect: 'manual' });
    assert.ok([302, 303, 307].includes(ret.status), `return redirects (${ret.status})`);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentTestMode, true);

    const receipt = await waitForMail((m) => m.to.includes(email) && /Payment receipt/.test(m.headers.subject), 'payment receipt');
    assertIdentity(receipt);
    assert.equal(receipt.headers.subject, `[TEST] Payment receipt for order ${order.orderNumber} – Flicker Kitchen`);
    assert.match(receipt.text, /TEST PAYMENT: this was a test-mode transaction\. No money was taken/);
    assert.ok(receipt.text.includes(init.body.data.reference));
    await waitForMail((m) => m.to.includes('staff-alerts@flicker.test') && m.headers.subject === `[Flicker Admin] Payment received for order ${order.orderNumber} (test mode)`, 'staff payment alert');

    // Return page visited again: no second receipt.
    await fetch(`${STOREFRONT_URL}/payments/mpgs/return?ref=${init.body.data.reference}`, { redirect: 'manual' });
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(allMail().filter((m) => m.to.includes(email) && /Payment receipt/.test(m.headers.subject)).length, 1, 'receipt sent once');
    assert.equal(allMail().filter((m) => m.to.includes(email) && /received/.test(m.headers.subject)).length, 1, 'confirmation sent once');
    const rows = await prisma.emailMessage.findMany({ where: { orderId: order.id } });
    assert.ok(rows.every((r) => r.status === 'SENT'), JSON.stringify(rows.map((r) => [r.kind, r.status, r.lastError])));
  });

  test('shipping updates: parcel shipped (tracking) and delivered, once each', async () => {
    const email = `ship-${uid()}@example.test`;
    const { order } = await placeOrder(email);
    // Fixture: a real (non-test) payment, so the dispatch gate allows shipping.
    await prisma.order.update({ where: { id: order.id }, data: { status: 'PAID', paymentStatus: 'SUCCESSFUL', paymentTestMode: false, paidAt: new Date() } });
    const courier = await call('/api/shipping/couriers', { cookie: admin, json: { name: `Mail Courier ${uid()}`, scope: 'DOMESTIC', trackingUrlTemplate: 'https://courier.example.test/t/{tracking}' } });
    const p = await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: order.items[0].id, quantity: 2 }], courierId: courier.body.data.id, trackingNumber: 'TRK-555' } });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    const ship = (status: string) => call(`/api/orders/${order.id}/shipments/${p.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status } });
    assert.equal((await ship('SHIPPED')).status, 200);
    const shipped = await waitForMail((m) => m.to.includes(email) && m.headers.subject === `Shipped: order ${order.orderNumber} – Flicker Kitchen`, 'shipped email');
    assertIdentity(shipped);
    assert.match(shipped.text, /Tracking number: TRK-555 \(Mail Courier/);
    assert.match(shipped.html, /https:\/\/courier\.example\.test\/t\/TRK-555/);
    assert.match(shipped.text, /5 Mail Road/);
    assert.equal((await ship('DELIVERED')).status, 200);
    await waitForMail((m) => m.to.includes(email) && m.headers.subject === `Delivered: order ${order.orderNumber} – Flicker Kitchen`, 'delivered email');
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(allMail().filter((m) => m.to.includes(email) && /^(Shipped|Delivered):/.test(m.headers.subject)).length, 2);
  });

  test('password reset: self-service email link works once; unknown emails get the same answer; admin can email a link', async () => {
    const email = `reset-${uid()}@example.test`;
    const reg = await sf('/api/account/register', { json: { firstName: 'Tobi', lastName: 'Ola', email, password: 'old-password-123456' } });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));

    const page = await sf('/account/forgot');
    assert.match(page.text, /Email me a reset link/, 'self-service form shown when SMTP is on');

    assert.equal((await sf('/api/account/forgot', { json: { email }, headers: { 'x-turnstile-token': 'bad' } })).status, 400, 'CAPTCHA required');
    const known = await sf('/api/account/forgot', { json: { email: email.toUpperCase() } });
    const unknown = await sf('/api/account/forgot', { json: { email: `nobody-${uid()}@example.test` } });
    assert.equal(known.status, 202);
    assert.deepEqual(unknown, known, 'identical response whether or not the account exists');
    assert.ok(!JSON.stringify(known.body).includes('token'), 'no link in the response');

    const mail = await waitForMail((m) => m.to.includes(email) && m.headers.subject === 'Reset your Flicker Kitchen password', 'reset email');
    assertIdentity(mail);
    const link = /(http\S+\/account\/reset\?token=[A-Za-z0-9_-]+)/.exec(mail.text)?.[1];
    assert.ok(link?.startsWith(`${STOREFRONT_URL}/account/reset?token=`), mail.text);
    const token = new URL(link!).searchParams.get('token')!;
    assert.equal((await sf('/api/account/reset', { json: { token, password: 'new-password-654321' } })).status, 200);
    assert.equal((await sf('/api/account/reset', { json: { token, password: 'another-password-999' } })).status >= 400, true, 'link works once');
    assert.equal((await sf('/api/account/login', { json: { email, password: 'new-password-654321' } })).status, 200);

    // Admin: "Email link to customer".
    const customer = await prisma.customer.findUniqueOrThrow({ where: { email } });
    const { cookie: support } = await loginAs('SUPPORT_STAFF');
    const r = await call(`/api/customers/${customer.id}/reset-email`, { cookie: support, method: 'POST' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(!JSON.stringify(r.body).includes('token'), 'link never returned to staff');
    await waitForMail((m) => m.to.includes(email) && m.headers.subject === 'Reset your Flicker Kitchen password' && !m.text.includes(token), 'admin-sent reset email');
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'customer.resetEmail', entityId: customer.id } });
    assert.ok(audit && !audit.summary.includes('token='));
  });

  test('Admin Emails page: SMTP status without secrets, delivery log, test email (Super Admin only)', async () => {
    const page = await call('/emails', { cookie: admin });
    assert.equal(page.status, 200);
    const html = String(page.body);
    assert.match(html, /Email provider: SMTP connected/);
    assert.match(html, /Flicker Kitchen &lt;orders@qch\.fyi&gt;/);
    assert.match(html, /support@qch\.fyi/);
    assert.ok(!html.includes(SMTP_PASSWORD), 'password never shown');
    assert.ok(!html.includes('mock-user@qch.fyi'), 'SMTP user name never shown');
    assert.match(html, /data-testid="email-log"/);

    const { cookie: support } = await loginAs('SUPPORT_STAFF');
    assert.equal((await call('/api/emails/test', { cookie: support, json: { to: 'x@example.test' } })).status, 403);
    const to = `test-${uid()}@example.test`;
    const r = await call('/api/emails/test', { cookie: admin, json: { to } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const m = await waitForMail((x) => x.to.includes(to), 'test email', 3000);
    assertIdentity(m);
    assert.equal(m.headers.subject, 'Flicker Kitchen email test');

    const integrations = String((await call('/integrations', { cookie: admin })).body);
    assert.match(integrations, /Email delivery \(SMTP\)/);
    assert.ok(!integrations.includes(SMTP_PASSWORD));
  });
});
