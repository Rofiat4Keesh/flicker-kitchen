import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, PNG_BYTES, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';
import { cjSellingPriceNgn, usdRate } from '../../src/server/cj';

/**
 * CJdropshipping integration against a local mock of the CJ API 2.0 (responses follow the shapes in
 * CJ's documentation). The Admin server is started with CJ_API_BASE_URL pointing here and a mock key.
 */
const KEY = 'CJ-integration-mock-key';
const TOKEN = `mock-token-${uid()}`;
const PID = `PID-${uid()}`;
const SKU_A = `CJTEST${uid()}-Black`;
const SKU_B = `CJTEST${uid()}-Red`;
const state = { tokenCalls: 0, unauthorised: 0, priceA: 10, stockA: 120, lastQuery: '', createCalls: 0, payCalls: 0, failCreate: 0, loseResponse: 0, freightCalls: 0, lastProductQuery: '' };
type MockCjOrder = { orderId: string; orderNum: string; shipmentOrderId: string; orderStatus: string; trackNumber: string | null; logisticName: string; body: Record<string, any> };
const cjOrders = new Map<string, MockCjOrder>();
const findMockOrder = (id: string) => cjOrders.get(id) ?? [...cjOrders.values()].find((o) => o.orderId === id);
let mock: Server;

const ok = (data: unknown) => JSON.stringify({ code: 200, result: true, message: 'Success', data, requestId: 'mock', success: true });

function product() {
  const base = `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}`;
  return {
    pid: PID, productNameEn: 'Mock Non-stick Frying Pan', productSku: 'CJTESTPAN', bigImage: `${base}/img/main.png`,
    productImageSet: [`${base}/img/main.png`, `${base}/img/side.png`, 'https://192.168.1.10/private.png'],
    productWeight: 900, categoryName: 'Home & Garden > Kitchen > Cookware', entryCode: '7323930000',
    description: '<p>Durable <b>non-stick</b> pan.</p><script>alert(1)</script><ul><li>28 cm</li></ul>', sellPrice: 10,
    variants: [
      { vid: 'VID-A', pid: PID, variantNameEn: 'Pan Black', variantSku: SKU_A, variantKey: 'Black', variantImage: `${base}/img/black.png`, variantSellPrice: state.priceA, variantWeight: 950, variantLength: 300, variantWidth: 290, variantHeight: 60, inventories: [{ countryCode: 'CN', totalInventory: state.stockA - 20 }, { countryCode: 'US', totalInventory: 20 }] },
      { vid: 'VID-B', pid: PID, variantNameEn: 'Pan Red', variantSku: SKU_B, variantKey: 'Red', variantSellPrice: 11, variantWeight: 950, inventories: [{ countryCode: 'CN', totalInventory: 5 }] },
    ],
  };
}

before(async () => {
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (url.pathname.startsWith('/img/')) {
      res.setHeader('content-type', 'image/png');
      return res.end(PNG_BYTES);
    }
    if (url.pathname === '/api2.0/v1/authentication/getAccessToken' && req.method === 'POST') {
      state.tokenCalls++;
      if (JSON.parse(body || '{}').apiKey !== KEY) return res.end(JSON.stringify({ code: 1601000, result: false, message: 'User not find', data: null }));
      return res.end(ok({ openId: 1, accessToken: TOKEN, accessTokenExpiryDate: new Date(Date.now() + 180 * 86400_000).toISOString(), refreshToken: 'r', refreshTokenExpiryDate: new Date(Date.now() + 180 * 86400_000).toISOString() }));
    }
    if (req.headers['cj-access-token'] !== TOKEN) {
      state.unauthorised++;
      return res.end(JSON.stringify({ code: 1600001, result: false, message: 'Authentication failed', data: null }));
    }
    if (url.pathname === '/api2.0/v1/product/listV2') {
      state.lastQuery = url.searchParams.toString();
      return res.end(ok({ pageSize: 20, pageNumber: 1, totalRecords: 1, totalPages: 1, content: [{ productList: [{ id: PID, nameEn: 'Mock Non-stick Frying Pan', sku: 'CJTESTPAN', bigImage: `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}/img/main.png`, sellPrice: '10.00', threeCategoryName: 'Cookware' }] }] }));
    }
    if (url.pathname === '/api2.0/v1/product/query') {
      state.lastProductQuery = url.searchParams.toString();
      const known = url.searchParams.get('pid') === PID || [SKU_A, SKU_B].includes(url.searchParams.get('variantSku') ?? '');
      if (!known) return res.end(JSON.stringify({ code: 1602001, result: false, message: 'Product not found', data: null }));
      return res.end(ok(product()));
    }
    if (url.pathname === '/api2.0/v1/logistic/freightCalculate' && req.method === 'POST') {
      state.freightCalls++;
      return res.end(ok([{ logisticName: 'CJPacket Ordinary', logisticPrice: 7.5, logisticAging: '10-20' }, { logisticName: 'CJPacket Sensitive', logisticPrice: 5.25, logisticAging: '12-25' }, { logisticName: 'DHL', logisticPrice: 31, logisticAging: '3-7' }]));
    }
    if (url.pathname === '/api2.0/v1/shopping/order/createOrderV2' && req.method === 'POST') {
      state.createCalls++;
      const b = JSON.parse(body || '{}');
      if (state.failCreate > 0) { state.failCreate--; return res.end(JSON.stringify({ code: 1603001, result: false, message: 'Service temporarily unavailable', data: null })); }
      if (cjOrders.has(b.orderNumber)) return res.end(JSON.stringify({ code: 1603002, result: false, message: 'ORDER_CODE_EXIST', data: null }));
      const o: MockCjOrder = { orderId: `CJ${uid()}`, orderNum: b.orderNumber, shipmentOrderId: `SO${uid()}`, orderStatus: b.payType === 3 ? 'UNPAID' : 'PENDING', trackNumber: null, logisticName: b.logisticName, body: b };
      cjOrders.set(b.orderNumber, o);
      // Simulates CJ creating the order but the response being lost on the way back.
      if (state.loseResponse > 0) { state.loseResponse--; res.statusCode = 502; res.setHeader('content-type', 'text/html'); return res.end('<html>Bad gateway</html>'); }
      return res.end(ok({ orderId: o.orderId, orderNumber: o.orderNum, shipmentOrderId: o.shipmentOrderId, orderStatus: o.orderStatus, interceptOrderReasons: [] }));
    }
    if (url.pathname === '/api2.0/v1/shopping/order/getOrderDetail') {
      const o = findMockOrder(url.searchParams.get('orderId') ?? '');
      if (!o) return res.end(JSON.stringify({ code: 1603003, result: false, message: 'Order not found', data: null }));
      return res.end(ok({ orderId: o.orderId, orderNum: o.orderNum, shipmentOrderId: o.shipmentOrderId, orderStatus: o.orderStatus, trackNumber: o.trackNumber, logisticName: o.logisticName }));
    }
    if (url.pathname === '/api2.0/v1/shopping/pay/payBalanceV2' && req.method === 'POST') {
      state.payCalls++;
      const id = JSON.parse(body || '{}').shipmentOrderId;
      const o = [...cjOrders.values()].find((x) => x.shipmentOrderId === id);
      if (!o) return res.end(JSON.stringify({ code: 1603004, result: false, message: 'shipment order not found', data: null }));
      if (!o.body.isSandbox) return res.end(JSON.stringify({ code: 1603005, result: false, message: 'mock refuses non-sandbox payment', data: null }));
      o.orderStatus = 'PENDING';
      return res.end(ok({ payId: `PAY${uid()}` }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ code: 404, result: false, message: 'not found', data: null }));
  });
  await new Promise<void>((r) => mock.listen(Number(process.env.CJ_MOCK_PORT ?? 3197), '127.0.0.1', r));
});

after(async () => {
  await new Promise<void>((r) => mock.close(() => r()));
  await prisma.$disconnect();
});

describe('CJdropshipping integration (mock API)', () => {
  test('search uses the API key once for a token, then the CJ-Access-Token header; product managers can use it, support staff cannot', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const page = await call('/cj?q=frying%20pan', { cookie });
    assert.equal(page.status, 200);
    assert.match(page.body, /Mock Non-stick Frying Pan/);
    assert.match(state.lastQuery, /keyWord=frying\+pan/);
    assert.equal(state.tokenCalls, 1);
    assert.doesNotMatch(page.body, new RegExp(KEY));
    const detail = await call(`/cj/${PID}`, { cookie });
    assert.equal(detail.status, 200);
    assert.match(detail.body, new RegExp(SKU_A));
    assert.match(detail.body, /CJ shipping to Nigeria/);
    assert.match(String(detail.body).replace(/<!-- -->/g, ''), /CJPacket Sensitive: US\$5\.25/, 'CJ freight quotes shown, cheapest first');
    assert.equal(state.tokenCalls, 1, 'token is reused');
    assert.match(state.lastProductQuery ?? '', /features=enable_inventory/, 'stock is requested from CJ');
    const support = await loginAs('SUPPORT_STAFF');
    assert.match((await call('/cj', { cookie: support.cookie })).headers.get('location') ?? '', /\/admin\/forbidden$/);
    assert.equal((await call('/api/cj/import', { cookie: support.cookie, json: { pid: PID, vid: 'VID-A' } })).status, 403);
    assert.equal((await call('/api/cj/sync', { cookie: support.cookie, method: 'POST' })).status, 403);
  });

  test('connected page has an enabled Search button; "Test CJ connection" reports CJ\'s answer without the key', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const page = await call('/cj', { cookie });
    assert.match(page.body, /<button class="fk-btn-primary" type="submit">Search<\/button>/, 'Search is enabled when CJ_API_KEY is set');
    assert.doesNotMatch(page.body, /cj-search-off/);
    const t = await call('/api/cj/test', { cookie, method: 'POST' });
    assert.equal(t.status, 200);
    const d = (t.body as { data: { ok: boolean; total: number; sample: string[] } }).data;
    assert.equal(d.ok, true);
    assert.ok(d.sample.includes('Mock Non-stick Frying Pan'));
    assert.match(state.lastQuery, /keyWord=kitchen/);
    assert.doesNotMatch(JSON.stringify(t.body), new RegExp(KEY));
    const support = await loginAs('SUPPORT_STAFF');
    assert.equal((await call('/api/cj/test', { cookie: support.cookie, method: 'POST' })).status, 403);
  });

  test('markup: only pricing staff can change it; 10% by default', async () => {
    const pm = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/cj/settings', { cookie: pm.cookie, method: 'PUT', json: { markupPercent: 50 } })).status, 403);
    const fin = await loginAs('FINANCE_MANAGER');
    assert.equal((await call('/api/cj/settings', { cookie: fin.cookie, method: 'PUT', json: { markupPercent: -1 } })).status, 400);
    const saved = await call('/api/cj/settings', { cookie: fin.cookie, method: 'PUT', json: { markupPercent: 10 } });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.markupPercent, 10);
  });

  test('import creates and publishes a product priced at CJ cost + 10% in naira, with stock, weight, size and copied images; no duplicates', async () => {
    const fin = await loginAs('FINANCE_MANAGER');
    const today = new Date().toISOString().slice(0, 10); // UTC date: never in the future, whatever the time of day
    assert.equal((await call('/api/currency/rates', { cookie: fin.cookie, json: { rate: '1500', source: 'CJ test rate', observedAt: today } })).status, 201);
    const rate = await usdRate();
    assert.ok(rate);
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const res = await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-A' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const p = await prisma.product.findUniqueOrThrow({ where: { id: res.body.data.id }, include: { images: true, supplier: true } });
    assert.equal(p.status, 'ACTIVE');
    assert.equal(p.supplierVariantId, 'VID-A');
    assert.equal(Number(p.priceAmount), cjSellingPriceNgn(10, 10, rate!.ngnPer));
    if (rate!.ngnPer === 1500) assert.equal(Number(p.priceAmount), 16500);
    assert.equal(p.priceCurrency, 'NGN');
    assert.equal(p.name, 'Mock Non-stick Frying Pan – Black');
    assert.equal(p.supplier?.name, 'CJdropshipping');
    assert.equal(p.supplierSku, SKU_A);
    assert.equal(p.stockQuantity, 120);
    assert.equal(String(p.weightKg), '0.95');
    assert.equal(String(p.lengthCm), '30');
    assert.equal(p.hsCode, '7323930000');
    assert.equal(p.description, 'Durable non-stick pan.\n28 cm');
    assert.equal(p.images.length, 3, 'variant + 2 product images; the private-network URL is skipped');
    assert.ok(p.images.every((i) => i.url.startsWith('/uploads/')));
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'cj.import', entityId: p.id } });
    assert.match(audit?.summary ?? '', /US\$10\.00 \+ 10%/);
    // Published straight away: visible in the shop.
    assert.equal((await call(`/products/${p.id}`, { cookie })).status, 200);
    assert.equal((await fetch(`${STOREFRONT_URL}/products/${p.slug}`)).status, 200);
    const again = await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-A' } });
    assert.equal(again.status, 409);
    assert.equal(again.body.fieldErrors.productId[0], p.id);
    assert.equal((await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'NOPE' } })).status, 404);
  });

  test('delivery fee for CJ items = CJ cheapest freight to the customer\'s country in naira (cached); and checkout charges the same', async () => {
    const p = await prisma.product.findFirstOrThrow({ where: { supplierSku: SKU_A } });
    const rate = (await usdRate())!;
    const quote = (country: string, state = '') => fetch(`${STOREFRONT_URL}/api/shipping/quote`, { method: 'POST', headers: { 'content-type': 'application/json', origin: STOREFRONT_URL }, body: JSON.stringify({ country, state, items: [{ productId: p.id, quantity: 2 }] }) }).then((r) => r.json());
    const before = state.freightCalls;
    const ng = (await quote('NG', 'Lagos')).data;
    assert.equal(ng.status, 'QUOTED');
    assert.equal(ng.fee, Math.ceil(5.25 * rate.ngnPer), 'cheapest CJ method (US$5.25) in naira, rounded up');
    assert.equal(ng.supplierFee, ng.fee);
    assert.equal(ng.estimate, '12-25 days');
    assert.equal(ng.express.available, false);
    assert.doesNotMatch(JSON.stringify(ng), /CJ|Sensitive/, 'no supplier or CJ method name shown to customers');
    assert.equal(state.freightCalls, before + 1);
    assert.equal((await quote('NG', 'Lagos')).data.fee, ng.fee);
    assert.equal(state.freightCalls, before + 1, 'cached: CJ asked once');
    // Checkout charges the same fee.
    const order = await fetch(`${STOREFRONT_URL}/api/checkout`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: STOREFRONT_URL, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, 'x-forwarded-for': `10.6.${Math.floor(Math.random() * 250)}.2` },
      body: JSON.stringify({ idempotencyKey: `cj-freight-${uid()}`, email: `cj-freight-${uid()}@flicker.test`, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', acceptTerms: true, items: [{ productId: p.id, quantity: 2 }], address: { fullName: 'Ada Obi', phone: '+2348012345678', line1: '1 Marina', city: 'Lagos', state: 'Lagos', country: 'Nigeria' } }),
    });
    const ob = await order.json();
    assert.equal(order.status, 201, JSON.stringify(ob));
    const saved = await prisma.order.findUniqueOrThrow({ where: { orderNumber: ob.data.orderNumber } });
    assert.equal(Number(saved.shippingAmount), ng.fee);
    assert.equal(Number(saved.total), Number(p.priceAmount) * 2 + ng.fee);
    // Fixture clean-up: put the 2 units back so the next test's stock figures are unchanged.
    await prisma.product.update({ where: { id: p.id }, data: { stockQuantity: { increment: 2 } } });
  });

  test('sync updates price and stock from CJ and records the change', async () => {
    state.priceA = 12;
    state.stockA = 80;
    const rate = (await usdRate())!;
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const res = await call('/api/cj/sync', { cookie, method: 'POST' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.priceChanged >= 1);
    const p = await prisma.product.findFirstOrThrow({ where: { supplierSku: SKU_A } });
    assert.equal(Number(p.priceAmount), cjSellingPriceNgn(12, 10, rate.ngnPer));
    assert.equal(p.stockQuantity, 80);
    const mv = await prisma.stockMovement.findFirst({ where: { productId: p.id, note: 'CJdropshipping stock sync' } });
    assert.equal(mv?.change, -40);
    // The integrations page reports the connection without exposing the key.
    const sa = await loginAs('SUPER_ADMIN');
    const integ = await call('/integrations', { cookie: sa.cookie });
    assert.match(integ.body, /CJdropshipping/);
    assert.doesNotMatch(integ.body, new RegExp(KEY));
  });
});

describe('CJdropshipping supplier orders: admin approval, direct-to-customer (mock API, CJ sandbox mode)', () => {
  // These tests cover the approval gate, so automatic ordering (on by default) is switched off first;
  // the last test switches it back on.
  before(async () => {
    const sa = await loginAs('SUPER_ADMIN');
    const r = await call('/api/cj/settings', { cookie: sa.cookie, method: 'PUT', json: { autoOrder: false } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.autoOrder, false);
  });
  // Clearly-marked fixtures in the disposable test database. paymentTestMode=true is an MPGS TEST payment;
  // paymentTestMode=false stands in for a verified payment so the customer-facing steps can be checked.
  async function cjOrder(opts: { paid?: boolean; testPayment?: boolean; qty?: number } = {}) {
    const p = await prisma.product.findFirstOrThrow({ where: { supplierSku: SKU_A } });
    const email = `cj-customer-${uid()}@flicker.test`;
    const qty = opts.qty ?? 2;
    return prisma.order.create({
      data: {
        orderNumber: `FK-IT-CJ-${uid()}`.toUpperCase(),
        status: opts.paid === false ? 'PENDING' : 'PAID',
        paymentStatus: opts.paid === false ? 'UNPAID' : 'SUCCESSFUL',
        paymentProvider: 'MPGS', paymentTestMode: opts.testPayment ?? true, paidAt: opts.paid === false ? null : new Date(),
        subtotal: String(Number(p.priceAmount) * qty), total: String(Number(p.priceAmount) * qty), currency: 'NGN',
        contactEmail: email, contactName: 'Grace Hopper', contactPhone: '+44 7700 900123', shippingCountry: 'GB',
        shippingAddress: { fullName: 'Grace Hopper', line1: '10 Downing Street', line2: 'Flat 2', city: 'London', state: 'Greater London', postalCode: 'SW1A 2AA', country: 'GB' },
        items: { create: { productId: p.id, productName: p.name, unitPrice: p.priceAmount, quantity: qty, lineTotal: String(Number(p.priceAmount) * qty) } },
      },
    });
  }
  const act = (cookie: string, orderId: string, json: Record<string, unknown>) => call(`/api/orders/${orderId}/cj`, { cookie, json });

  test('paid orders wait for approval and NOTHING is sent to CJ before it; only Super Admin/Admin may approve', async () => {
    const before = state.createCalls;
    const o = await cjOrder();
    const unpaid = await cjOrder({ paid: false });
    const admin = await loginAs('ADMIN');
    const page = await call('/cj', { cookie: admin.cookie });
    assert.equal(page.status, 200);
    assert.match(page.body, new RegExp(o.orderNumber));
    assert.doesNotMatch(page.body, new RegExp(unpaid.orderNumber), 'unpaid orders are not queued');
    const detail = await call(`/orders/${o.id}`, { cookie: admin.cookie });
    assert.match(detail.body, /Awaiting admin approval: not sent to CJ/);
    const notes = await call('/notifications', { cookie: admin.cookie });
    assert.match(notes.body, /Paid orders waiting for CJ approval/);
    for (const role of ['ORDER_MANAGER', 'FINANCE_MANAGER', 'PRODUCT_MANAGER', 'SUPPORT_STAFF'] as const) {
      const s = await loginAs(role);
      assert.equal((await act(s.cookie!, o.id, { action: 'approve' })).status, 403, role);
    }
    const refused = await act(admin.cookie!, unpaid.id, { action: 'approve' });
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /Only paid orders/);
    assert.equal(state.createCalls, before, 'no CJ order was created');
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: { in: [o.id, unpaid.id] } } }), 0);
  });

  test('approval creates exactly one CJ sandbox order with the customer\'s own address; duplicate approvals are refused', async () => {
    const o = await cjOrder({ qty: 3 });
    const admin = await loginAs('ADMIN');
    const [c0, p0] = [state.createCalls, state.payCalls];
    // Two approvals at the same moment (double click / two admins): exactly one succeeds.
    const [a, b] = await Promise.all([act(admin.cookie!, o.id, { action: 'approve' }), act(admin.cookie!, o.id, { action: 'approve' })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409], JSON.stringify([a.body, b.body]));
    assert.equal(state.createCalls, c0 + 1, 'one CJ order');
    const again = await act(admin.cookie!, o.id, { action: 'approve' });
    assert.equal(again.status, 409);
    assert.equal(state.createCalls, c0 + 1);
    const sent = cjOrders.get(o.orderNumber)!;
    assert.ok(sent);
    const body = sent.body;
    assert.equal(body.payType, 3, 'create only: payment is a separate, controlled step');
    assert.equal(body.isSandbox, 1);
    assert.equal(body.shippingCountryCode, 'GB');
    assert.equal(body.shippingCountry, 'United Kingdom');
    assert.equal(body.shippingCustomerName, 'Grace Hopper');
    assert.equal(body.shippingAddress, '10 Downing Street');
    assert.equal(body.shippingAddress2, 'Flat 2');
    assert.equal(body.shippingCity, 'London');
    assert.equal(body.shippingProvince, 'Greater London');
    assert.equal(body.shippingZip, 'SW1A 2AA');
    assert.equal(body.shippingPhone, '+44 7700 900123');
    assert.equal(body.email, o.contactEmail);
    assert.equal(body.fromCountryCode, 'CN');
    assert.equal(body.logisticName, 'CJPacket Sensitive', 'cheapest quoted method');
    assert.deepEqual(body.products.map((x: { vid: string; quantity: number }) => [x.vid, x.quantity]), [['VID-A', 3]]);
    assert.equal(state.payCalls, p0 + 1, 'sandbox payment simulated once');
    const so = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id }, include: { shipment: { include: { items: true, supplier: true } } } });
    assert.equal(so.status, 'PAID');
    assert.equal(so.sandbox, true);
    assert.equal(so.externalId, sent.orderId);
    assert.ok(so.approvedByName);
    assert.equal(so.shipment?.supplier?.name, 'CJdropshipping');
    assert.equal(so.shipment?.items[0].quantity, 3);
    const actions = (await prisma.adminAuditLog.findMany({ where: { entityId: o.id }, select: { action: true } })).map((x) => x.action);
    for (const x of ['cj.order.approve', 'cj.order.submit', 'cj.order.pay']) assert.ok(actions.includes(x), x);
    // A TEST customer payment never shows the customer a dispatch.
    const order = await prisma.order.findUniqueOrThrow({ where: { id: o.id }, include: { events: true } });
    assert.equal(order.status, 'PAID');
    assert.ok(!order.events.some((e) => !e.internal && e.type === 'FULFILMENT_STARTED'));
  });

  test('rejection sends nothing and cannot be followed by an approval', async () => {
    const o = await cjOrder();
    const admin = await loginAs('ADMIN');
    const c0 = state.createCalls;
    assert.equal((await act(admin.cookie!, o.id, { action: 'reject', reason: '' })).status, 400);
    const r = await act(admin.cookie!, o.id, { action: 'reject', reason: 'Customer asked to cancel' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.status, 'REJECTED');
    assert.equal((await act(admin.cookie!, o.id, { action: 'approve' })).status, 409);
    assert.equal(state.createCalls, c0);
    const audit = await prisma.adminAuditLog.findFirst({ where: { entityId: o.id, action: 'cj.order.reject' } });
    assert.match(audit?.summary ?? '', /Customer asked to cancel/);
  });

  test('a failed CJ request is recorded and can be retried; a lost response never creates a second CJ order', async () => {
    const admin = await loginAs('ADMIN');
    const o = await cjOrder();
    state.failCreate = 1;
    const failed = await act(admin.cookie!, o.id, { action: 'approve' });
    assert.equal(failed.status, 502);
    let so = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id } });
    assert.equal(so.status, 'FAILED');
    assert.match(so.lastError ?? '', /temporarily unavailable/);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityId: o.id, action: 'cj.order.failed' } }));
    assert.equal((await act(admin.cookie!, o.id, { action: 'approve' })).status, 409, 'not a second approval');
    const retried = await act(admin.cookie!, o.id, { action: 'retry' });
    assert.equal(retried.status, 200, JSON.stringify(retried.body));
    so = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id } });
    assert.equal(so.status, 'PAID');
    assert.equal(so.attempts, 2);
    assert.equal((await act(admin.cookie!, o.id, { action: 'retry' })).status, 409, 'nothing left to retry');

    // CJ creates the order but the reply is lost: the retry finds it instead of ordering twice.
    const o2 = await cjOrder();
    state.loseResponse = 1;
    assert.equal((await act(admin.cookie!, o2.id, { action: 'approve' })).status, 502);
    const c0 = state.createCalls;
    const r2 = await act(admin.cookie!, o2.id, { action: 'retry' });
    assert.equal(r2.status, 200, JSON.stringify(r2.body));
    assert.equal(state.createCalls, c0, 'the retry adopted the existing CJ order');
    const so2 = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o2.id } });
    assert.equal(so2.externalId, cjOrders.get(o2.orderNumber)!.orderId);
    assert.equal([...cjOrders.values()].filter((x) => x.orderNum === o2.orderNumber).length, 1);
  });

  test('status and tracking sync: a paid order moves to Processing, Shipped and Delivered and the customer sees the tracking', async () => {
    const admin = await loginAs('ADMIN');
    const o = await cjOrder({ testPayment: false });
    assert.equal((await act(admin.cookie!, o.id, { action: 'approve' })).status, 200);
    let order = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    assert.equal(order.status, 'PROCESSING');
    const mockOrder = cjOrders.get(o.orderNumber)!;
    mockOrder.orderStatus = 'SHIPPED';
    mockOrder.trackNumber = 'CJTRACK123456GB';
    const s1 = await act(admin.cookie!, o.id, { action: 'sync' });
    assert.equal(s1.status, 200, JSON.stringify(s1.body));
    assert.equal(s1.body.data.changed, 1);
    const sh = await prisma.shipment.findFirstOrThrow({ where: { orderId: o.id } });
    assert.equal(sh.status, 'SHIPPED');
    assert.equal(sh.trackingNumber, 'CJTRACK123456GB');
    order = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    assert.equal(order.status, 'SHIPPED');
    // The customer's tracking page shows it (Storefront, shared database).
    const track = await fetch(`${STOREFRONT_URL}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json', origin: STOREFRONT_URL, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, 'x-forwarded-for': `10.4.${Math.floor(Math.random() * 250)}.1` }, body: JSON.stringify({ orderNumber: o.orderNumber, email: o.contactEmail }) });
    const view = await track.json();
    assert.equal(track.status, 200, JSON.stringify(view));
    assert.equal(view.data.shipments[0].trackingNumber, 'CJTRACK123456GB');
    assert.ok(view.data.events.some((e: { message: string }) => /fulfilment partner/.test(e.message)));
    assert.ok(!view.data.events.some((e: { message: string }) => /CJdropshipping|sandbox|supplier/i.test(e.message)), 'supplier details stay internal');
    assert.equal(view.data.shipments[0].carrier, 'CJPacket Sensitive');
    mockOrder.orderStatus = 'DELIVERED';
    assert.equal((await call('/api/cj/orders/sync', { cookie: admin.cookie, method: 'POST' })).status, 200);
    order = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    assert.equal(order.status, 'DELIVERED');
    assert.equal((await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id } })).status, 'DELIVERED');
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityId: o.id, action: 'cj.order.sync' } }));
  });

  test('for a TEST customer payment, CJ updates are recorded for staff but never shown to the customer as dispatched', async () => {
    const admin = await loginAs('ADMIN');
    const o = await cjOrder({ testPayment: true });
    assert.equal((await act(admin.cookie!, o.id, { action: 'approve' })).status, 200);
    const m = cjOrders.get(o.orderNumber)!;
    m.orderStatus = 'SHIPPED';
    m.trackNumber = 'CJTESTTRACK1';
    assert.equal((await act(admin.cookie!, o.id, { action: 'sync' })).status, 200);
    const so = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id }, include: { shipment: true } });
    assert.equal(so.status, 'SHIPPED');
    assert.equal(so.trackingNumber, 'CJTESTTRACK1');
    assert.equal(so.shipment?.status, 'PENDING');
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'PAID');
  });

  test('scheduled automation: refuses a wrong secret; syncs CJ stock, prices and tracking; never sends an order that awaits approval', async () => {
    const url = `${STOREFRONT_URL}/admin/api/automation/run`;
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    assert.equal((await fetch(url, { method: 'POST', headers: { authorization: 'Bearer wrong-secret-wrong-secret-wrong-secret' } })).status, 401);
    const waiting = await cjOrder({ testPayment: false });
    const shipped = await cjOrder({ testPayment: false });
    const admin = await loginAs('ADMIN');
    assert.equal((await act(admin.cookie!, shipped.id, { action: 'approve' })).status, 200);
    const m = cjOrders.get(shipped.orderNumber)!;
    m.orderStatus = 'SHIPPED'; m.trackNumber = 'CJAUTOTRACK9';
    state.stockA = 64;
    const c0 = state.createCalls;
    const res = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${process.env.AUTOMATION_SECRET}` } });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.deepEqual(body.data.steps.map((s: { name: string }) => s.name), ['CJ prices and stock', 'Automatic supplier ordering', 'CJ order status and tracking', 'Email retries']);
    assert.equal(state.createCalls, c0, 'automation never creates CJ orders');
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: waiting.id } }), 0, 'the unapproved order is still waiting');
    assert.equal((await prisma.shipment.findFirstOrThrow({ where: { orderId: shipped.id } })).trackingNumber, 'CJAUTOTRACK9');
    assert.equal((await prisma.product.findFirstOrThrow({ where: { supplierSku: SKU_A } })).stockQuantity, 64);
    const integ = await call('/integrations', { cookie: (await loginAs('SUPER_ADMIN')).cookie });
    assert.match(integ.body, /Scheduled automation/);
    assert.doesNotMatch(integ.body, new RegExp(process.env.AUTOMATION_SECRET!));
  });

  test('automatic supplier ordering: only Super Admin/Admin can switch it; when on, paid orders are sent once without an admin; test payments never become live orders', async () => {
    const fin = await loginAs('FINANCE_MANAGER');
    assert.equal((await call('/api/cj/settings', { cookie: fin.cookie, method: 'PUT', json: { autoOrder: true } })).status, 403);
    const sa = await loginAs('SUPER_ADMIN');
    assert.equal((await call('/api/cj/settings', { cookie: sa.cookie, method: 'PUT', json: { autoOrder: true } })).status, 200);
    const o = await cjOrder({ testPayment: true });
    const unpaid = await cjOrder({ paid: false });
    const c0 = state.createCalls;
    const url = `${STOREFRONT_URL}/admin/api/automation/run`;
    const run = () => fetch(url, { method: 'POST', headers: { authorization: `Bearer ${process.env.AUTOMATION_SECRET}` } }).then((r) => r.json());
    const body = await run();
    const step = body.data.steps.find((x: { name: string }) => x.name === 'Automatic supplier ordering');
    assert.match(step.detail, /sent to CJ/);
    const so = await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: o.id } });
    assert.equal(so.approvedByName, 'Automatic supplier ordering');
    assert.equal(so.sandbox, true, 'sandbox mode: simulated CJ order');
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: unpaid.id } }), 0, 'unpaid orders are never sent');
    const after1 = state.createCalls;
    assert.ok(after1 > c0);
    await run();
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: o.id } }), 1, 'never sent twice');
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'cj.order.approve', entityId: o.id } });
    assert.match(audit?.summary ?? '', /approved for CJdropshipping/);
    const page = await call('/cj', { cookie: sa.cookie });
    assert.match(String(page.body), /cj-auto-on/);
  });
});
