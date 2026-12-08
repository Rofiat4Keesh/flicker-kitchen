import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
const KEY = process.env.PAYSTACK_SECRET_KEY ?? 'sk_test_integration_mock_key';
let admin: string;
let mock: Server;
const initialized = new Map<string, { amount: number; email: string; currency: string; auth: string }>();
/** Per-reference override of what Paystack's verify endpoint reports. */
const verifyAs = new Map<string, Partial<{ status: string; amount: number; currency: string; domain: string }>>();

async function sf(path: string, opts: { json?: unknown; origin?: string | null; headers?: Record<string, string>; raw?: string } = {}) {
  const post = opts.json !== undefined || opts.raw !== undefined;
  const headers: Record<string, string> = { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(opts.headers ?? {}) };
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
  mock = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { status: false, message: 'Invalid key' });
      if (req.method === 'POST' && req.url === '/transaction/initialize') {
        const b = JSON.parse(data);
        initialized.set(b.reference, { amount: b.amount, email: b.email, currency: b.currency, auth: req.headers.authorization! });
        return send(200, { status: true, message: 'Authorization URL created', data: { authorization_url: `https://checkout.paystack.com/mock-${b.reference}`, access_code: 'ac', reference: b.reference } });
      }
      const m = /^\/transaction\/verify\/(.+)$/.exec(req.url ?? '');
      if (req.method === 'GET' && m) {
        const ref = decodeURIComponent(m[1]);
        const init = initialized.get(ref);
        if (!init) return send(400, { status: false, message: 'Transaction reference not found' });
        const o = verifyAs.get(ref) ?? {};
        return send(200, { status: true, message: 'Verification successful', data: { status: o.status ?? 'success', reference: ref, amount: o.amount ?? init.amount, currency: o.currency ?? init.currency, domain: o.domain ?? 'test', channel: 'card', gateway_response: 'Successful', paid_at: new Date().toISOString() } });
      }
      send(404, { status: false, message: 'Not found' });
    });
  });
  await new Promise<void>((r) => mock.listen(Number(process.env.PAYSTACK_MOCK_PORT ?? 3198), '127.0.0.1', r));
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

const sign = (raw: string) => createHmac('sha512', KEY).update(raw).digest('hex');

describe('payments: Paystack sandbox (test mode) with server-side verification', () => {
  test('pay → verify on callback → order Paid (test mode); idempotent; dispatch stays blocked for test payments', async () => {
    const { order, token, email } = await placeOrder();
    assert.equal(Number(order.total), 16500, '₦12,500 + ₦4,000 Lagos delivery');
    const page = await sf(`/order/${order.orderNumber}?t=${token}`);
    assert.match(page.body, /data-testid="pay-now"/);
    assert.match(page.body, /Test mode/);

    assert.equal((await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token: 'wrong' } })).status, 404, 'only the owner or guest link');
    assert.equal((await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token }, origin: 'https://evil.example' })).status, 403);
    const init = await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(init.status, 200, JSON.stringify(init.body));
    const { reference, authorizationUrl } = init.body.data;
    assert.match(authorizationUrl, /^https:\/\/checkout\.paystack\.com\//);
    assert.deepEqual(initialized.get(reference), { amount: 1650000, email, currency: 'NGN', auth: `Bearer ${KEY}` });
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'PENDING');

    // Not paid yet: parcels cannot be dispatched.
    const sh = await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: order.items[0].id, quantity: 1 }] } });
    assert.equal(sh.status, 201, JSON.stringify(sh.body));
    assert.equal((await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } })).status, 409);

    const cb = await sf(`/payments/paystack/callback?reference=${reference}&trxref=${reference}`);
    assert.equal(cb.status, 303);
    assert.match(cb.headers.get('location') ?? '', new RegExp(`/track\\?order=${order.orderNumber}&payment=paid$`));
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.deepEqual([paid.status, paid.paymentStatus, paid.paymentProvider, paid.paymentTestMode, paid.paymentReference], ['PAID', 'SUCCESSFUL', 'PAYSTACK', true, reference]);
    assert.ok(paid.paidAt);
    assert.match((await sf(`/payments/paystack/callback?reference=${reference}`)).headers.get('location') ?? '', /payment=already_paid/);
    assert.equal(await prisma.orderEvent.count({ where: { orderId: order.id, type: 'PAYMENT_CONFIRMED' } }), 1, 'confirmed once');
    assert.match((await sf('/track?payment=paid')).body, /data-testid="payment-result"/);

    const blocked = await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } });
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.error, /test mode/);
    assert.equal((await call(`/api/orders/${order.id}/status`, { cookie: admin, json: { status: 'PROCESSING' } })).status, 409);
    assert.match((await call(`/orders/${order.id}`, { cookie: admin })).body, /data-testid="test-payment"/);
    const { cookie: superAdmin } = await loginAs('SUPER_ADMIN');
    assert.match((await call('/settings', { cookie: superAdmin })).body, /Ready: test key set/);
    assert.equal((await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token } })).status, 409, 'already paid');

    // A verified live payment (not test mode) unlocks dispatch.
    await prisma.order.update({ where: { id: order.id }, data: { paymentTestMode: false } });
    assert.equal((await call(`/api/orders/${order.id}/shipments/${sh.body.data.id}`, { cookie: admin, method: 'PATCH', json: { status: 'SHIPPED' } })).status, 200);
  });

  test('webhook: signature required, result always re-verified with Paystack; failures and amount mismatches are not paid', async () => {
    const a = await placeOrder();
    const ia = (await sf('/api/payments/paystack/initialize', { json: { orderNumber: a.order.orderNumber, email: a.email } })).body.data;
    assert.ok(ia?.reference, 'tracking-page access (order number + email) can pay too');
    const raw = JSON.stringify({ event: 'charge.success', data: { reference: ia.reference, amount: 1 } });
    assert.equal((await sf('/api/payments/paystack/webhook', { raw, origin: null, headers: { 'x-paystack-signature': 'f'.repeat(128) } })).status, 401);
    assert.equal((await sf('/api/payments/paystack/webhook', { raw, origin: null })).status, 401);
    const ok = await sf('/api/payments/paystack/webhook', { raw, origin: null, headers: { 'x-paystack-signature': sign(raw) } });
    assert.equal(ok.status, 200);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: a.order.id } })).paymentStatus, 'SUCCESSFUL', 'verified amount used, not the webhook body');

    const b = await placeOrder();
    const ib = (await sf('/api/payments/paystack/initialize', { json: { orderNumber: b.order.orderNumber, token: b.token } })).body.data;
    verifyAs.set(ib.reference, { status: 'failed' });
    const rawB = JSON.stringify({ event: 'charge.success', data: { reference: ib.reference } });
    await sf('/api/payments/paystack/webhook', { raw: rawB, origin: null, headers: { 'x-paystack-signature': sign(rawB) } });
    const ob = await prisma.order.findUniqueOrThrow({ where: { id: b.order.id } });
    assert.deepEqual([ob.status, ob.paymentStatus], ['PENDING', 'FAILED'], 'a forged/failed charge is not trusted');

    const c = await placeOrder();
    const ic = (await sf('/api/payments/paystack/initialize', { json: { orderNumber: c.order.orderNumber, token: c.token } })).body.data;
    verifyAs.set(ic.reference, { amount: 100 });
    assert.match((await sf(`/payments/paystack/callback?reference=${ic.reference}`)).headers.get('location') ?? '', /payment=mismatch/);
    const oc = await prisma.order.findUniqueOrThrow({ where: { id: c.order.id } });
    assert.notEqual(oc.paymentStatus, 'SUCCESSFUL');
    assert.ok(await prisma.orderEvent.findFirst({ where: { orderId: c.order.id, type: 'PAYMENT_MISMATCH', internal: true } }));
    assert.match((await sf('/payments/paystack/callback?reference=NOPE')).headers.get('location') ?? '', /payment=unknown/);
  });

  test('orders awaiting a delivery quotation cannot be paid until staff set the fee', async () => {
    const { order, token } = await placeOrder('Lagos', null); // no weight → fee to be confirmed
    assert.equal(order.shippingMethod, 'TO_BE_CONFIRMED');
    const r = await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /delivery fee/);
    assert.doesNotMatch((await sf(`/order/${order.orderNumber}?t=${token}`)).body, /data-testid="pay-now"/);
    assert.equal((await call(`/api/orders/${order.id}/shipping-quote`, { cookie: admin, json: { amount: '5000' } })).status, 200);
    const ok = await sf('/api/payments/paystack/initialize', { json: { orderNumber: order.orderNumber, token } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(initialized.get(ok.body.data.reference)!.amount, 1750000);
  });
});
