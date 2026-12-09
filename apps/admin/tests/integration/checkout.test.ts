import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, storefront, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let adminCookie: string;
let teapot: { id: string; slug: string; name: string };
let draft: { id: string };

/** Storefront JSON call with this site's Origin (or a forged one) and an optional customer cookie. */
async function sf(path: string, opts: { json?: unknown; method?: string; cookie?: string; origin?: string | null } = {}) {
  const method = opts.method ?? (opts.json !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? SF_ORIGIN : opts.origin;
  if (origin && method !== 'GET') headers.origin = origin;
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method, headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined, redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  const token = /fk_customer_session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  return { status: res.status, body, setCookie: res.headers.get('set-cookie') ?? '', cookie: token ? `fk_customer_session=${token}` : undefined };
}

const address = { fullName: 'Ada Obi', phone: '+234 801 234 5678', line1: '12 Garden Road', city: 'Kubwa', state: 'Federal Capital Territory', country: 'Nigeria' };
const order = (items: unknown, extra: Record<string, unknown> = {}) => ({
  idempotencyKey: randomUUID(), email: `buyer-${uid()}@example.test`, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', address, acceptTerms: true, items, ...extra,
});
const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id }, select: { stockQuantity: true } })).stockQuantity;

before(async () => {
  ({ cookie: adminCookie } = await loginAs('ADMIN'));
  const t = await call('/api/products', { cookie: adminCookie, json: { name: `Checkout Teapot ${uid()}`, priceAmount: '12500.50', status: 'ACTIVE', stockQuantity: 5, supplierName: 'Secret Supplier' } });
  teapot = t.body.data;
  draft = (await call('/api/products', { cookie: adminCookie, json: { name: `Checkout Draft ${uid()}`, priceAmount: '10', status: 'DRAFT', stockQuantity: 5 } })).body.data;
});
after(() => prisma.$disconnect());

describe('checkout and orders (no live payment)', () => {
  test('guest checkout creates a PENDING/UNPAID order priced from the database and deducts stock once', async () => {
    const body = order([{ productId: teapot.id, quantity: 2, priceAmount: '1' }], { note: 'Call before delivery' });
    const before = await stockOf(teapot.id);
    const res = await sf('/api/checkout', { json: body });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const { orderNumber, guestToken } = res.body.data;
    assert.match(orderNumber, /^FK-\d{6}-[A-Z0-9]{6}$/);
    assert.ok(guestToken);
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: { items: true, events: true, stockMovements: true } });
    assert.equal(o.status, 'PENDING');
    assert.equal(o.paymentStatus, 'UNPAID');
    assert.equal(o.subtotal.toString(), '25001');
    assert.equal(o.total.toString(), '25001');
    assert.equal(o.shippingAmount.toString(), '0');
    assert.equal(o.currency, 'NGN');
    assert.equal(o.contactEmail, body.email);
    assert.equal(o.customerNote, 'Call before delivery');
    assert.equal(o.items[0].unitPrice.toString(), '12500.5');
    assert.equal(o.stockDeducted, true);
    assert.equal(o.stockMovements.length, 1);
    assert.equal(o.stockMovements[0].change, -2);
    assert.equal(o.events[0].type, 'ORDER_PLACED');
    assert.equal(await stockOf(teapot.id), before - 2);

    // Retry / double click with the same key: same order, stock not deducted again.
    const again = await sf('/api/checkout', { json: body });
    assert.equal(again.status, 200);
    assert.equal(again.body.data.orderNumber, orderNumber);
    assert.equal(await stockOf(teapot.id), before - 2);
    assert.equal(await prisma.order.count({ where: { idempotencyKey: body.idempotencyKey } }), 1);

    // Confirmation page needs the token; never shows supplier data.
    const page = await storefront(`/order/${orderNumber}?t=${encodeURIComponent(guestToken)}`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.ok(html.includes(orderNumber));
    assert.ok(html.includes('Your order has been received'));
    assert.ok(!html.includes('Secret Supplier'));
    assert.ok((await (await storefront(`/order/${orderNumber}`)).text()).includes('Order not found'));
    assert.ok((await (await storefront(`/order/${orderNumber}?t=wrong-token-value`)).text()).includes('Order not found'));

    // The Admin Portal sees the order with contact details and history.
    const adminOrder = await call(`/api/orders/${o.id}`, { cookie: adminCookie });
    assert.equal(adminOrder.status, 200);
    assert.equal(adminOrder.body.data.contactPhone, '+2348012345678');
    assert.equal(adminOrder.body.data.customer.passwordHash, undefined);
    const list = await call(`/api/orders?q=${encodeURIComponent(body.email)}`, { cookie: adminCookie });
    assert.equal(list.body.data.items.length, 1);
  });

  test('not enough stock or inactive products: nothing is ordered and stock is unchanged', async () => {
    const before = await stockOf(teapot.id);
    const short = await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: before + 1 }]) });
    assert.equal(short.status, 409);
    assert.match(short.body.error, /not enough stock/i);
    assert.equal(await stockOf(teapot.id), before);
    const inactive = await sf('/api/checkout', { json: order([{ productId: draft.id, quantity: 1 }]) });
    assert.equal(inactive.status, 409);
    assert.equal(await stockOf(draft.id), 5);
  });

  test('validation, CSRF and empty carts', async () => {
    const noTerms = await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: 1 }], { acceptTerms: false }) });
    assert.equal(noTerms.status, 400);
    assert.ok(noTerms.body.fieldErrors.acceptTerms);
    const badState = await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: 1 }], { address: { ...address, state: 'Atlantis' } }) });
    assert.equal(badState.status, 400);
    assert.ok(badState.body.fieldErrors['address.state']);
    assert.equal((await sf('/api/checkout', { json: order([]) })).status, 400);
    assert.equal((await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: 1 }]), origin: 'https://evil.example' })).status, 403);
    assert.equal((await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: 1 }]), origin: null })).status, 403);
  });

  test('tracking, shipping with a tracking number, and cancellation restocks exactly once', async () => {
    const body = order([{ productId: teapot.id, quantity: 1 }]);
    const { orderNumber } = (await sf('/api/checkout', { json: body })).body.data;
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber } });

    const tracked = await sf('/api/track', { json: { orderNumber: orderNumber.toLowerCase(), email: body.email.toUpperCase() } });
    assert.equal(tracked.status, 200);
    assert.equal(tracked.body.data.status, 'PENDING');
    assert.equal(tracked.body.data.customerId, undefined);
    assert.equal((await sf('/api/track', { json: { orderNumber, email: 'someone-else@example.test' } })).status, 404);

    // Internal note: visible in admin, never to the customer.
    assert.equal((await call(`/api/orders/${o.id}/notes`, { cookie: adminCookie, json: { message: 'Supplier ref SUP-99' } })).status, 201);
    const tracked2 = await sf('/api/track', { json: { orderNumber, email: body.email } });
    assert.ok(!JSON.stringify(tracked2.body).includes('SUP-99'));

    // Cancel: stock returns once.
    const before = await stockOf(teapot.id);
    const c1 = await call(`/api/orders/${o.id}/status`, { cookie: adminCookie, json: { status: 'CANCELLED' } });
    assert.equal(c1.status, 200);
    assert.equal(await stockOf(teapot.id), before + 1);
    assert.equal((await call(`/api/orders/${o.id}/status`, { cookie: adminCookie, json: { status: 'CANCELLED' } })).status, 409);
    assert.equal(await stockOf(teapot.id), before + 1);
    const moves = await prisma.stockMovement.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'asc' } });
    assert.deepEqual(moves.map((m) => m.reason), ['ORDER_PLACED', 'ORDER_CANCELLED']);
    const events = await prisma.orderEvent.findMany({ where: { orderId: o.id } });
    assert.ok(events.some((e) => e.type === 'STATUS_CANCELLED' && e.message.includes('Stock returned')));

    // Ship flow with tracking (order set to PAID directly in the DB: payments cannot be set from the portal).
    const { orderNumber: n2 } = (await sf('/api/checkout', { json: order([{ productId: teapot.id, quantity: 1 }], { email: body.email }) })).body.data;
    const o2 = await prisma.order.update({ where: { orderNumber: n2 }, data: { status: 'PAID', paymentStatus: 'SUCCESSFUL' } });
    assert.equal((await call(`/api/orders/${o2.id}/status`, { cookie: adminCookie, json: { status: 'PROCESSING' } })).status, 200);
    assert.equal((await call(`/api/orders/${o2.id}/status`, { cookie: adminCookie, json: { status: 'SHIPPED', carrier: 'GIG Logistics', trackingNumber: 'TRK123' } })).status, 200);
    const t = await sf('/api/track', { json: { orderNumber: n2, email: body.email } });
    assert.equal(t.body.data.status, 'SHIPPED');
    assert.equal(t.body.data.trackingNumber, 'TRK123');
  });

  test('staff stock adjustments are recorded with reason and admin', async () => {
    assert.equal((await call(`/api/inventory/${teapot.id}`, { cookie: adminCookie, json: { mode: 'increment', quantity: 10, note: 'Supplier delivery' } })).status, 200);
    const history = await call(`/api/inventory/${teapot.id}`, { cookie: adminCookie });
    assert.equal(history.status, 200);
    assert.equal(history.body.data[0].reason, 'ADMIN_INCREASE');
    assert.equal(history.body.data[0].note, 'Supplier delivery');
    assert.equal((await call(`/inventory/${teapot.id}`, { cookie: adminCookie })).status, 200);
  });
});

describe('customer accounts', () => {
  test('register, sign in, profile, addresses, signed-in checkout, order history and sign out', async () => {
    const email = `cust-${uid()}@example.test`;
    const reg = await sf('/api/account/register', { json: { firstName: 'Chi', lastName: 'Eze', email, password: 'customer-pass-1' } });
    assert.equal(reg.status, 201);
    assert.match(reg.setCookie, /HttpOnly/i);
    assert.match(reg.setCookie, /Path=\//i);
    assert.equal((await sf('/api/account/register', { json: { firstName: 'X', lastName: 'Y', email, password: 'customer-pass-1' } })).status, 409);
    const row = await prisma.customer.findUniqueOrThrow({ where: { email } });
    assert.match(row.passwordHash ?? '', /^scrypt\$/);

    assert.equal((await sf('/api/account/login', { json: { email, password: 'wrong-password-x' } })).status, 401);
    const login = await sf('/api/account/login', { json: { email, password: 'customer-pass-1' } });
    assert.equal(login.status, 200);
    const cookie = login.cookie!;
    assert.equal((await sf('/api/account/me', { cookie })).body.data.email, email);
    assert.equal((await sf('/api/account/me')).body.data, null);

    // A customer session gives no access to the Admin Portal.
    assert.equal((await call('/api/products', { cookie })).status, 401);

    assert.equal((await sf('/api/account/profile', { method: 'PATCH', cookie, json: { firstName: 'Chioma', lastName: 'Eze', phone: '08031234567' } })).status, 200);
    const addr = await sf('/api/account/addresses', { cookie, json: { ...address, label: 'Home' } });
    assert.equal(addr.status, 201);
    assert.equal(addr.body.data.isDefault, true);

    // Another customer cannot see or change it.
    const other = await sf('/api/account/register', { json: { firstName: 'Ola', lastName: 'Ade', email: `other-${uid()}@example.test`, password: 'customer-pass-2' } });
    assert.equal((await sf(`/api/account/addresses/${addr.body.data.id}`, { method: 'DELETE', cookie: other.cookie })).status, 404);
    assert.equal((await sf('/api/account/addresses', { cookie: other.cookie })).body.data.length, 0);

    const placed = await sf('/api/checkout', { cookie, json: order([{ productId: teapot.id, quantity: 1 }], { email, saveAddress: true }) });
    assert.equal(placed.status, 201);
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.equal(o.customerId, row.id);
    const account = await fetch(`${STOREFRONT_URL}/account`, { redirect: 'manual' });
    assert.equal(account.status, 307, 'signed out → redirect to sign in');
    const accountHtml = await (await fetch(`${STOREFRONT_URL}/account`, { headers: { cookie } })).text();
    assert.ok(accountHtml.includes(o.orderNumber));
    const ownerView = await (await fetch(`${STOREFRONT_URL}/order/${o.orderNumber}`, { headers: { cookie } })).text();
    assert.ok(ownerView.includes(o.orderNumber) && !ownerView.includes('Order not found'));
    const otherView = await (await fetch(`${STOREFRONT_URL}/order/${o.orderNumber}`, { headers: { cookie: other.cookie! } })).text();
    assert.ok(otherView.includes('Order not found'));

    // Wishlist is saved to the account (inactive products ignored).
    const wl = await sf('/api/account/wishlist', { method: 'PUT', cookie, json: { productIds: [teapot.id, draft.id, 'nope'] } });
    assert.deepEqual(wl.body.data, [teapot.id]);
    assert.deepEqual((await sf('/api/account/wishlist', { cookie })).body.data, [teapot.id]);

    assert.equal((await sf('/api/account/logout', { method: 'POST', cookie })).status, 200);
    assert.equal((await sf('/api/account/me', { cookie })).body.data, null);
    assert.equal((await sf('/api/account/addresses', { cookie })).status, 401);
  });

  test('support creates a one-time password link; old password stops working; link cannot be reused', async () => {
    const email = `reset-${uid()}@example.test`;
    await sf('/api/account/register', { json: { firstName: 'Ngozi', lastName: 'Okafor', email, password: 'original-pass-1' } });
    const c = await prisma.customer.findUniqueOrThrow({ where: { email } });
    const list = await call(`/api/customers?q=${email}`, { cookie: adminCookie });
    assert.equal(list.body.data.items[0].passwordHash, undefined, 'hash never returned');
    assert.equal(list.body.data.items[0].registered, true);
    const pm = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call(`/api/customers/${c.id}/reset-link`, { cookie: pm.cookie, method: 'POST' })).status, 403);
    const support = await loginAs('SUPPORT_STAFF');
    const link = await call(`/api/customers/${c.id}/reset-link`, { cookie: support.cookie, method: 'POST' });
    assert.equal(link.status, 201);
    const token = new URL(link.body.data.path, STOREFRONT_URL).searchParams.get('token')!;
    const entry = await prisma.adminAuditLog.findFirst({ where: { entityType: 'Customer', entityId: c.id, action: 'customer.resetLink' } });
    assert.ok(entry, 'reset links are audited');
    assert.ok(!entry.summary.includes(token), 'the link is never logged');
    assert.equal((await sf('/api/account/reset', { json: { token, password: 'brand-new-pass-2' } })).status, 200);
    assert.equal((await sf('/api/account/reset', { json: { token, password: 'another-pass-3' } })).status, 400);
    assert.equal((await sf('/api/account/login', { json: { email, password: 'original-pass-1' } })).status, 401);
    assert.equal((await sf('/api/account/login', { json: { email, password: 'brand-new-pass-2' } })).status, 200);
  });

  test('account and checkout pages load', async () => {
    for (const p of ['/checkout', '/track', '/account/login', '/account/register', '/account/forgot', '/account/reset?token=x']) {
      assert.equal((await storefront(p)).status, 200, p);
    }
  });
});
