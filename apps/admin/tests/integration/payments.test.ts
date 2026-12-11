import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
const MERCHANT = process.env.MPGS_MERCHANT_ID ?? 'TESTMOCKMERCHANT';
const PASSWORD = process.env.MPGS_API_PASSWORD ?? 'integration-mock-password';
const NOTIFY_SECRET = process.env.MPGS_NOTIFICATION_SECRET ?? 'integration-mock-notification-secret';
const API = `/api/rest/version/100/merchant/${MERCHANT}`;
const AUTH = `Basic ${Buffer.from(`merchant.${MERCHANT}:${PASSWORD}`).toString('base64')}`;
let admin: string;
let mock: Server;

/** What the mock gateway was asked to charge, by MPGS order ID. */
const sessions = new Map<string, { sessionId: string; amount: string; currency: string; returnUrl: string; successIndicator: string; operation: string }>();
/** Per-order override of what Retrieve Order reports. */
const orderAs = new Map<string, Partial<{ status: string; result: string; amount: number; currency: string; totalCapturedAmount: number }>>();

async function sf(path: string, opts: { json?: unknown; origin?: string | null; headers?: Record<string, string>; raw?: string } = {}) {
  const post = opts.json !== undefined || opts.raw !== undefined;
  const headers: Record<string, string> = { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, ...(opts.headers ?? {}) };
  if (post) headers['content-type'] = 'application/json';
  const origin = opts.origin === undefined ? SF_ORIGIN : opts.origin;
  if (post && origin) headers.origin = origin;
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: post ? 'POST' : 'GET', headers, body: opts.raw ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined), redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body, headers: res.headers };
}

before(async () => {
  ({ cookie: admin } = await loginAs('ADMIN'));
  // A local stand-in for the MPGS REST API and Checkout.js (no requests leave this machine).
  mock = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.method === 'GET' && req.url === '/static/checkout/checkout.min.js') {
        // Minimal Checkout.js: "pays" at once and returns to returnUrl, as MPGS does after a payment.
        res.writeHead(200, { 'content-type': 'application/javascript', 'access-control-allow-origin': '*' });
        return res.end(`window.Checkout={s:null,configure:function(c){this.s=c.session.id},showPaymentPage:function(){fetch('/mock/return/'+this.s).then(function(r){return r.text()}).then(function(u){location.assign(u)})}};`);
      }
      const ret = /^\/mock\/return\/(.+)$/.exec(req.url ?? '');
      if (req.method === 'GET' && ret) {
        const s = [...sessions.values()].find((x) => x.sessionId === ret[1]);
        res.writeHead(s ? 200 : 404, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
        return res.end(s ? `${s.returnUrl}&resultIndicator=${s.successIndicator}&sessionVersion=1` : '');
      }
      if (req.headers.authorization !== AUTH) return send(401, { result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Invalid credentials.' } });
      if (req.method === 'POST' && req.url === `${API}/session`) {
        const b = JSON.parse(data);
        if (b.apiOperation !== 'INITIATE_CHECKOUT') return send(400, { result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Unsupported operation' } });
        const sessionId = `SESSION${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
        const successIndicator = randomUUID().replace(/-/g, '').slice(0, 16);
        sessions.set(b.order.id, { sessionId, amount: b.order.amount, currency: b.order.currency, returnUrl: b.interaction.returnUrl, successIndicator, operation: b.interaction.operation });
        return send(201, { merchant: MERCHANT, result: 'SUCCESS', session: { id: sessionId, updateStatus: 'SUCCESS', version: '1' }, successIndicator });
      }
      const m = new RegExp(`^${API}/order/(.+)$`).exec(req.url ?? '');
      if (req.method === 'GET' && m) {
        const id = decodeURIComponent(m[1]);
        const s = sessions.get(id);
        if (!s) return send(400, { result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Unable to find order.' } });
        const o = orderAs.get(id) ?? {};
        const amount = o.amount ?? Number(s.amount);
        return send(200, { id, result: o.result ?? 'SUCCESS', status: o.status ?? 'CAPTURED', amount, currency: o.currency ?? s.currency, totalCapturedAmount: o.totalCapturedAmount ?? amount, transaction: [{ result: 'SUCCESS', response: { gatewayCode: 'APPROVED' }, sourceOfFunds: { type: 'CARD' } }] });
      }
      send(404, { result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Not found' } });
    });
  });
  await new Promise<void>((r) => mock.listen(Number(process.env.MPGS_MOCK_PORT ?? 3198), '127.0.0.1', r));
});
after(async () => {
  await new Promise<void>((r) => mock.close(() => r()));
  await prisma.$disconnect();
});

async function placeOrder(state = 'Lagos', weightKg: string | null = '1') {
  const product = (await call('/api/products', { cookie: admin, json: { name: `Pay Pot ${uid()}`, priceAmount: '12500', status: 'ACTIVE', stockQuantity: 20, ...(weightKg ? { weightKg } : {}) } })).body.data;
  const email = `pay-${uid()}@example.test`;
  const placed = await sf('/api/checkout', { json: {
    displayCurrency: 'NGN', email, firstName: 'Bisi', lastName: 'Ade', phone: '+2348012345671', acceptTerms: true, idempotencyKey: randomUUID(),
    address: { fullName: 'Bisi Ade', phone: '+2348012345671', line1: '1 Road', city: 'Ikeja', state, country: 'NG' },
    items: [{ productId: product.id, quantity: 1 }],
  } });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber }, include: { items: true } });
  return { order, email, token: placed.body.data.guestToken as string };
}

const notify = (orderId: string, secret: string | null = NOTIFY_SECRET) =>
  sf('/api/payments/mpgs/notification', { raw: JSON.stringify({ order: { id: orderId, amount: 1, status: 'CAPTURED' } }), origin: null, headers: secret ? { 'x-notification-secret': secret } : {} });

describe('payments: MPGS Hosted Checkout (test mode) with server-side verification', () => {
  test('pay → return → Retrieve Order → order Paid (test mode); idempotent; dispatch stays blocked for test payments', async () => {
    const { order, token } = await placeOrder();
    assert.equal(Number(order.total), 16500, '₦12,500 + ₦4,000 Lagos delivery');
    const page = await sf(`/order/${order.orderNumber}?t=${token}`);
    assert.match(page.body, /data-testid="pay-now"/);
    assert.match(page.body, /MPGS/);
    assert.match(page.body, /Test mode/);
    assert.doesNotMatch(page.body, /Paystack/);
    assert.equal((await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token } })).status, 404, 'Paystack removed');

    assert.equal((await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token: 'wrong' } })).status, 404, 'only the owner or guest link');
    assert.equal((await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token }, origin: 'https://evil.example' })).status, 403);
    const init = await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(init.status, 200, JSON.stringify(init.body));
    const { reference, sessionId, scriptUrl, cancelUrl } = init.body.data;
    assert.match(reference, new RegExp(`^${order.orderNumber}-[0-9A-F]{8}$`));
    assert.equal(scriptUrl, `${process.env.MPGS_GATEWAY_URL}/static/checkout/checkout.min.js`);
    assert.match(cancelUrl, new RegExp(`/track\\?order=${order.orderNumber}&payment=cancelled$`));
    const s = sessions.get(reference)!;
    assert.deepEqual([s.sessionId, s.amount, s.currency, s.operation], [sessionId, '16500.00', 'NGN', 'PURCHASE']);
    assert.match(s.returnUrl, new RegExp(`/payments/mpgs/return\\?ref=${reference}$`));
    const txn = await prisma.paymentTransaction.findUniqueOrThrow({ where: { reference } });
    assert.deepEqual([txn.provider, txn.amountMinor, txn.checkoutSessionId, txn.successIndicator, txn.testMode], ['MPGS', 1650000, sessionId, s.successIndicator, true]);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'PENDING');

    // Not paid yet: parcels cannot be dispatched.
    const sh = await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: order.items[0].id, quantity: 1 }] } });
    assert.equal(sh.status, 201, JSON.stringify(sh.body));
    assert.equal((await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } })).status, 409);

    // A forged resultIndicator changes nothing: the server asks MPGS. Here MPGS says "not captured yet".
    orderAs.set(reference, { status: 'AUTHENTICATION_INITIATED', result: 'PENDING' });
    assert.match((await sf(`/payments/mpgs/return?ref=${reference}&resultIndicator=${s.successIndicator}`)).headers.get('location') ?? '', /payment=pending$/);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'PENDING');
    orderAs.delete(reference);

    const cb = await sf(`/payments/mpgs/return?ref=${reference}&resultIndicator=${s.successIndicator}&sessionVersion=1`);
    assert.equal(cb.status, 303);
    assert.match(cb.headers.get('location') ?? '', new RegExp(`/track\\?order=${order.orderNumber}&payment=paid$`));
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.deepEqual([paid.status, paid.paymentStatus, paid.paymentProvider, paid.paymentTestMode, paid.paymentReference], ['PAID', 'SUCCESSFUL', 'MPGS', true, reference]);
    assert.ok(paid.paidAt);
    assert.match((await prisma.paymentTransaction.findUniqueOrThrow({ where: { reference } })).gatewayResponse ?? '', /CAPTURED, APPROVED, indicator matched/);
    assert.match((await sf(`/payments/mpgs/return?ref=${reference}`)).headers.get('location') ?? '', /payment=already_paid/);
    assert.equal((await notify(reference)).status, 200);
    assert.equal(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'PAYMENT_CONFIRMED' } }), 1, 'confirmed once');
    assert.match((await sf('/track?payment=paid')).body, /your payment is confirmed/);
    assert.match((await sf('/track?payment=cancelled')).body, /Nothing was charged/);

    const blocked = await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } });
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.error, /test mode/);
    assert.equal((await call(`/api/orders/${order.id}/status`, { cookie: admin, json: { status: 'PROCESSING' } })).status, 409);
    assert.match((await call(`/orders/${order.id}`, { cookie: admin })).body, /data-testid="test-payment"/);
    const { cookie: superAdmin } = await loginAs('SUPER_ADMIN');
    const settings = (await call('/settings', { cookie: superAdmin })).body as string;
    assert.match(settings, /data-testid="mpgs-status">Ready: TEST merchant TESTMOCKMERCHANT/);
    assert.doesNotMatch(settings, /integration-mock-password/, 'the API password is never shown');
    assert.equal((await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token } })).status, 409, 'already paid');

    // A verified live payment (not test mode) unlocks dispatch.
    await prisma.order.update({ where: { id: order.id }, data: { paymentTestMode: false } });
    assert.equal((await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } })).status, 200);
  });

  test('notification: secret required, result always re-verified with MPGS; failures and amount mismatches are not paid', async () => {
    const a = await placeOrder();
    const ia = (await sf('/api/payments/mpgs/session', { json: { orderNumber: a.order.orderNumber, email: a.email } })).body.data;
    assert.ok(ia?.reference, 'tracking-page access (order number + email) can pay too');
    assert.equal((await notify(ia.reference, 'wrong-secret')).status, 401);
    assert.equal((await notify(ia.reference, null)).status, 401);
    assert.equal((await notify(ia.reference)).status, 200);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: a.order.id } })).paymentStatus, 'SUCCESSFUL', 'verified amount used, not the notification body');

    const b = await placeOrder();
    const ib = (await sf('/api/payments/mpgs/session', { json: { orderNumber: b.order.orderNumber, token: b.token } })).body.data;
    orderAs.set(ib.reference, { status: 'FAILED', result: 'FAILURE' });
    await notify(ib.reference);
    const ob = await prisma.order.findUniqueOrThrow({ where: { id: b.order.id } });
    assert.deepEqual([ob.status, ob.paymentStatus], ['PENDING', 'FAILED'], 'a forged or failed payment is not trusted');
    // The customer can try again with a new MPGS order ID.
    const retry = await sf('/api/payments/mpgs/session', { json: { orderNumber: b.order.orderNumber, token: b.token } });
    assert.equal(retry.status, 200);
    assert.notEqual(retry.body.data.reference, ib.reference);

    const c = await placeOrder();
    const ic = (await sf('/api/payments/mpgs/session', { json: { orderNumber: c.order.orderNumber, token: c.token } })).body.data;
    orderAs.set(ic.reference, { amount: 100, totalCapturedAmount: 100 });
    assert.match((await sf(`/payments/mpgs/return?ref=${ic.reference}`)).headers.get('location') ?? '', /payment=mismatch/);
    const oc = await prisma.order.findUniqueOrThrow({ where: { id: c.order.id } });
    assert.notEqual(oc.paymentStatus, 'SUCCESSFUL');
    assert.ok(await prisma.orderEvent.findFirst({ where: { orderId: c.order.id, type: 'PAYMENT_MISMATCH', internal: true } }));
    assert.match((await sf('/payments/mpgs/return?ref=NOPE')).headers.get('location') ?? '', /payment=unknown/);
  });

  test('orders awaiting a delivery quotation cannot be paid until staff set the fee', async () => {
    const { order, token } = await placeOrder('Lagos', null); // no weight → fee to be confirmed
    assert.equal(order.shippingMethod, 'TO_BE_CONFIRMED');
    const r = await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /delivery fee/);
    assert.doesNotMatch((await sf(`/order/${order.orderNumber}?t=${token}`)).body, /data-testid="pay-now"/);
    assert.equal((await call(`/api/orders/${order.id}/shipping-quote`, { cookie: admin, json: { amount: '5000' } })).status, 200);
    const ok = await sf('/api/payments/mpgs/session', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(sessions.get(ok.body.data.reference)!.amount, '17500.00');
  });
});
