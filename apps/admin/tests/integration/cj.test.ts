import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { ADMIN_URL, call, loginAs, PNG_BYTES, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';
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
// CJ category tree (getCategory): third-level ids are what listV2 filters on and returns per product.
const CAT_CW = `CAT-CW-${uid()}`; // Cookware: kitchen utensils
const CAT_KT = `CAT-KT-${uid()}`; // Kitchen Tools & Gadgets: kitchen utensils
const CAT_DW = `CAT-DW-${uid()}`; // Drinkware: kitchen area, not utensils
const CAT_ST = `CAT-ST-${uid()}`; // Kitchen Storage: not utensils
const CAT_HD = `CAT-HD-${uid()}`; // Hoodies: not kitchen at all
const KPID1 = `KPID1-${uid()}`;
const KPID2 = `KPID2-${uid()}`;
const HPID = `HPID-${uid()}`;
const kitchenItems: Record<string, { name: string; cat: string; catName: string; sku: string; price: number }> = {
  [KPID1]: { name: 'Mock Silicone Spatula', cat: CAT_KT, catName: 'Kitchen Tools & Gadgets', sku: `CJSPAT${uid()}`, price: 2 },
  [KPID2]: { name: 'Mock Balloon Whisk', cat: CAT_KT, catName: 'Kitchen Tools & Gadgets', sku: `CJWHISK${uid()}`, price: 3 },
  [HPID]: { name: 'Mock Cotton Hoodie', cat: CAT_HD, catName: 'Hoodies & Sweatshirts', sku: `CJHOOD${uid()}`, price: 9 },
};
const categoryTree = () => [
  { categoryFirstName: 'Home, Garden & Furniture', categoryFirstList: [
    { categorySecondName: 'Kitchen, Dining & Bar', categorySecondList: [{ categoryId: CAT_CW, categoryName: 'Cookware' }, { categoryId: CAT_KT, categoryName: 'Kitchen Tools & Gadgets' }, { categoryId: CAT_DW, categoryName: 'Drinkware' }] },
    { categorySecondName: 'Home Storage', categorySecondList: [{ categoryId: CAT_ST, categoryName: 'Kitchen Storage' }] },
  ] },
  { categoryFirstName: "Women's Clothing", categoryFirstList: [{ categorySecondName: 'Tops & Sets', categorySecondList: [{ categoryId: CAT_HD, categoryName: 'Hoodies & Sweatshirts' }] }] },
];
const state = { listCategories: [] as string[], tokenCalls: 0, unauthorised: 0, priceA: 10, stockA: 120, lastQuery: '', createCalls: 0, payCalls: 0, failCreate: 0, loseResponse: 0, freightCalls: 0, lastProductQuery: '' };
type MockCjOrder = { orderId: string; orderNum: string; shipmentOrderId: string; orderStatus: string; trackNumber: string | null; logisticName: string; body: Record<string, any> };
const cjOrders = new Map<string, MockCjOrder>();
const findMockOrder = (id: string) => cjOrders.get(id) ?? [...cjOrders.values()].find((o) => o.orderId === id);
let mock: Server;

const ok = (data: unknown) => JSON.stringify({ code: 200, result: true, message: 'Success', data, requestId: 'mock', success: true });

function kitchenProduct(pid: string) {
  const base = `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}`;
  const k = kitchenItems[pid];
  return {
    pid, productNameEn: k.name, productSku: k.sku, bigImage: `${base}/img/${pid}.png`, productImageSet: [`${base}/img/${pid}.png`],
    productWeight: 100, categoryId: k.cat, categoryName: k.catName, description: `<p>${k.name}</p>`, sellPrice: k.price,
    variants: [{ vid: `${pid}-V`, pid, variantNameEn: k.name, variantSku: `${k.sku}-1`, variantKey: 'Standard', variantSellPrice: k.price, variantWeight: 120, inventories: [{ countryCode: 'CN', totalInventory: 50 }] }],
  };
}

function listItem(pid: string) {
  const base = `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}`;
  const k = kitchenItems[pid];
  return { id: pid, nameEn: k.name, sku: k.sku, bigImage: `${base}/img/${pid}.png`, sellPrice: k.price.toFixed(2), categoryId: k.cat, threeCategoryName: k.catName };
}

function product() {
  const base = `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}`;
  return {
    pid: PID, productNameEn: 'Mock Non-stick Frying Pan', productSku: 'CJTESTPAN', bigImage: `${base}/img/main.png`,
    productImageSet: [`${base}/img/main.png`, `${base}/img/side.png`, 'https://192.168.1.10/private.png'],
    productWeight: 900, categoryId: CAT_CW, categoryName: 'Home & Garden > Kitchen > Cookware', entryCode: '7323930000',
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
      const cat = url.searchParams.get('categoryId');
      if (cat) state.listCategories.push(cat);
      const pan = { id: PID, nameEn: 'Mock Non-stick Frying Pan', sku: 'CJTESTPAN', bigImage: `http://127.0.0.1:${process.env.CJ_MOCK_PORT ?? 3197}/img/main.png`, sellPrice: '10.00', categoryId: CAT_CW, threeCategoryName: 'Cookware' };
      // A rogue item from another category in the Kitchen Tools listing: the shop must drop it.
      const list = !cat || cat === CAT_CW ? [pan] : cat === CAT_KT ? [listItem(KPID1), listItem(KPID2), listItem(HPID)] : [];
      return res.end(ok({ pageSize: 100, pageNumber: Number(url.searchParams.get('page') ?? 1), totalRecords: list.length, totalPages: 1, content: [{ productList: list }] }));
    }
    if (url.pathname === '/api2.0/v1/product/getCategory') {
      return res.end(ok(categoryTree()));
    }
    if (url.pathname === '/api2.0/v1/product/query') {
      state.lastProductQuery = url.searchParams.toString();
      const kp = url.searchParams.get('pid') ?? '';
      if (kitchenItems[kp]) return res.end(ok(kitchenProduct(kp)));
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

/** The pan's Black option (CJ variant VID-A) and its product. */
const panBlack = () => prisma.productVariant.findFirstOrThrow({ where: { supplierSku: SKU_A }, include: { product: true } });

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
    const p = await prisma.product.findUniqueOrThrow({ where: { id: res.body.data.id }, include: { images: true, supplier: true, variants: true } });
    assert.equal(p.status, 'ACTIVE');
    // One shop product per CJ product: the CJ variant is an option of it, with its own CJ mapping.
    assert.equal(p.supplierProductId, PID);
    assert.equal(p.supplierVariantId, null);
    assert.deepEqual(p.optionNames, ['Colour']);
    assert.equal(p.variants.length, 1);
    const va = p.variants[0];
    assert.equal(va.supplierVariantId, 'VID-A');
    assert.equal(va.supplierSku, SKU_A);
    assert.deepEqual(va.options, { Colour: 'Black' });
    assert.equal(va.stockQuantity, 120);
    assert.equal(String(va.weightKg), '0.95');
    assert.equal(String(va.lengthCm), '30');
    assert.ok(va.imageId && p.images.some((i) => i.id === va.imageId), 'the variant keeps its own CJ photo');
    assert.equal(Number(p.priceAmount), cjSellingPriceNgn(10, 10, rate!.ngnPer));
    if (rate!.ngnPer === 1500) assert.equal(Number(p.priceAmount), 16500);
    assert.equal(p.priceCurrency, 'NGN');
    assert.equal(p.name, 'Mock Non-stick Frying Pan');
    assert.equal(p.supplier?.name, 'CJdropshipping');
    assert.equal(p.supplierSku, null);
    assert.equal(p.stockQuantity, 120, 'product stock = total of its variants');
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
    // The other colour joins the same product as a second option: no second listing.
    const red = await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-B' } });
    assert.equal(red.status, 201, JSON.stringify(red.body));
    assert.equal(red.body.data.id, p.id);
    const both = await prisma.product.findUniqueOrThrow({ where: { id: p.id }, include: { variants: { orderBy: { position: 'asc' } } } });
    assert.deepEqual(both.variants.map((v) => [v.supplierVariantId, v.supplierSku, (v.options as Record<string, string>).Colour, v.stockQuantity]), [['VID-A', SKU_A, 'Black', 120], ['VID-B', SKU_B, 'Red', 5]]);
    assert.equal(both.stockQuantity, 125);
    assert.equal(Number(both.priceAmount), cjSellingPriceNgn(10, 10, rate!.ngnPer), 'product price = lowest option price');
    assert.equal(await prisma.product.count({ where: { supplierProductId: PID } }), 1);
    assert.equal((await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-B' } })).status, 409, 'no duplicate option');
    // The shop page offers both colours, each with its own price.
    const html = (await (await fetch(`${STOREFRONT_URL}/products/${p.slug}`)).text()).replace(/<!-- -->/g, '');
    assert.match(html, /data-testid="option-Colour"/);
    assert.match(html, />Black</);
    assert.match(html, />Red</);
  });

  test('delivery fee for CJ items = CJ cheapest freight to the customer\'s country in naira (cached); and checkout charges the same', async () => {
    const v = await panBlack();
    const p = v.product;
    const rate = (await usdRate())!;
    const quote = (country: string, state = '') => fetch(`${STOREFRONT_URL}/api/shipping/quote`, { method: 'POST', headers: { 'content-type': 'application/json', origin: STOREFRONT_URL }, body: JSON.stringify({ country, state, items: [{ productId: p.id, variantId: v.id, quantity: 2 }] }) }).then((r) => r.json());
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
      body: JSON.stringify({ idempotencyKey: `cj-freight-${uid()}`, email: `cj-freight-${uid()}@flicker.test`, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', acceptTerms: true, items: [{ productId: p.id, variantId: v.id, quantity: 2 }], address: { fullName: 'Ada Obi', phone: '+2348012345678', line1: '1 Marina', city: 'Lagos', state: 'Lagos', country: 'Nigeria' } }),
    });
    const ob = await order.json();
    assert.equal(order.status, 201, JSON.stringify(ob));
    const saved = await prisma.order.findUniqueOrThrow({ where: { orderNumber: ob.data.orderNumber }, include: { items: true } });
    assert.equal(Number(saved.shippingAmount), ng.fee);
    assert.equal(Number(saved.total), Number(v.priceAmount) * 2 + ng.fee);
    assert.equal(saved.items[0].variantId, v.id);
    assert.equal(saved.items[0].variantLabel, 'Black');
    assert.equal(saved.items[0].sku, v.sku);
    assert.equal(saved.items[0].productName, 'Mock Non-stick Frying Pan (Black)');
    assert.equal((await panBlack()).stockQuantity, 118, 'the option\'s own stock is reduced');
    // Fixture clean-up: put the 2 units back so the next test's stock figures are unchanged.
    await prisma.productVariant.update({ where: { id: v.id }, data: { stockQuantity: { increment: 2 } } });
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
    const v = await panBlack();
    assert.equal(Number(v.priceAmount), cjSellingPriceNgn(12, 10, rate.ngnPer));
    assert.equal(v.stockQuantity, 80);
    assert.equal(v.product.stockQuantity, 85, 'product stock = Black 80 + Red 5');
    assert.equal(Number(v.product.priceAmount), cjSellingPriceNgn(11, 10, rate.ngnPer), 'product price follows the now-cheapest option (Red)');
    const mv = await prisma.stockMovement.findFirst({ where: { variantId: v.id, note: 'CJdropshipping stock sync' } });
    assert.equal(mv?.change, -40);
    // The integrations page reports the connection without exposing the key.
    const sa = await loginAs('SUPER_ADMIN');
    const integ = await call('/integrations', { cookie: sa.cookie });
    assert.match(integ.body, /CJdropshipping/);
    assert.doesNotMatch(integ.body, new RegExp(KEY));
  });
});

describe('CJdropshipping supplier orders: admin approval, direct-to-customer (mock API, CJ sandbox mode)', () => {
  // Clearly-marked fixtures in the disposable test database. paymentTestMode=true is an MPGS TEST payment;
  // paymentTestMode=false stands in for a verified payment so the customer-facing steps can be checked.
  async function cjOrder(opts: { paid?: boolean; testPayment?: boolean; qty?: number } = {}) {
    const v = await panBlack();
    const p = { ...v.product, priceAmount: v.priceAmount };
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
        items: { create: { productId: p.id, variantId: v.id, variantLabel: 'Black', sku: v.sku, productName: `${p.name} (Black)`, unitPrice: p.priceAmount, quantity: qty, lineTotal: String(Number(p.priceAmount) * qty) } },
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
    assert.deepEqual(body.data.steps.map((s: { name: string }) => s.name), ['CJ prices and stock', 'CJ kitchen utensils', 'CJ order status and tracking', 'Variant suggestions', 'Email retries']);
    assert.equal(state.createCalls, c0, 'automation never creates CJ orders');
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: waiting.id } }), 0, 'the unapproved order is still waiting');
    assert.equal((await prisma.shipment.findFirstOrThrow({ where: { orderId: shipped.id } })).trackingNumber, 'CJAUTOTRACK9');
    assert.equal((await panBlack()).stockQuantity, 64);
    const integ = await call('/integrations', { cookie: (await loginAs('SUPER_ADMIN')).cookie });
    assert.match(integ.body, /Scheduled automation/);
    assert.doesNotMatch(integ.body, new RegExp(process.env.AUTOMATION_SECRET!));
  });

  test('no automatic supplier ordering: paid orders are never sent to CJ without an admin, and it cannot be switched on', async () => {
    const sa = await loginAs('SUPER_ADMIN');
    const on = await call('/api/cj/settings', { cookie: sa.cookie, method: 'PUT', json: { autoOrder: true } });
    assert.equal(on.status, 400, 'automatic ordering cannot be switched on');
    assert.match(JSON.stringify(on.body), /needs an admin to approve/);
    // Even an old stored "on" value is ignored.
    const stored = await prisma.storeSetting.findUnique({ where: { key: 'cj.settings' } });
    const value = { ...((stored?.value as object) ?? {}), autoOrder: true };
    await prisma.storeSetting.upsert({ where: { key: 'cj.settings' }, create: { key: 'cj.settings', value, updatedByName: 'test' }, update: { value } });
    const paid = await cjOrder({ testPayment: true });
    const c0 = state.createCalls;
    const run = () => fetch(`${STOREFRONT_URL}/admin/api/automation/run`, { method: 'POST', headers: { authorization: `Bearer ${process.env.AUTOMATION_SECRET}` } }).then((r) => r.json());
    const body = await run();
    assert.ok(!body.data.steps.some((x: { name: string }) => /Automatic supplier ordering/.test(x.name)));
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(state.createCalls, c0, 'nothing sent to CJ');
    assert.equal(await prisma.supplierOrder.count({ where: { orderId: paid.id } }), 0, 'the paid order waits for an admin');
    const page = await call('/cj', { cookie: sa.cookie });
    assert.match(String(page.body), /cj-admin-approval/);
    assert.doesNotMatch(String(page.body), /cj-auto-toggle|Turn on automatic ordering/);
    // The admin approves: only now is the order sent.
    const ok = await call(`/api/orders/${paid.id}/cj`, { cookie: sa.cookie, method: 'POST', json: { action: 'approve' } });
    assert.ok(ok.status < 300, JSON.stringify(ok.body));
    assert.equal((await prisma.supplierOrder.findFirstOrThrow({ where: { orderId: paid.id } })).approvedByName, sa.user.name);
    assert.ok(state.createCalls > c0);
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any -- Playwright is provided by the environment, not a project dependency */
// Playwright is preinstalled on the test machine (no project dependency); without it the browser test is skipped, never faked.
const loadPlaywright = (): any => { try { return createRequire(`${process.cwd()}/`)('playwright'); } catch { return null; } };
const pwSkip = loadPlaywright() ? false : 'Playwright is not available on this machine';

describe('CJ kitchen utensils: only kitchen utensils, reviewed by an admin before they are published', () => {
  // Earlier scheduled runs in this file already scanned the kitchen categories: start from a clean slate.
  const clear = async () => {
    await prisma.storeSetting.deleteMany({ where: { key: { in: ['cj.kitchen', 'cj.kitchenScan'] } } });
    await prisma.cjCandidate.deleteMany({ where: { pid: { in: [PID, KPID1, KPID2, HPID] } } });
  };
  const candidate = (pid: string) => prisma.cjCandidate.findUniqueOrThrow({ where: { pid } });
  before(clear);
  after(clear);

  test('support staff cannot list, review or refresh; the suggested selection holds only kitchen-utensil categories', async () => {
    const support = await loginAs('SUPPORT_STAFF');
    assert.match((await call('/cj/review', { cookie: support.cookie })).headers.get('location') ?? '', /\/admin\/forbidden$/);
    assert.equal((await call('/api/cj/kitchen/refresh', { cookie: support.cookie, method: 'POST' })).status, 403);
    assert.equal((await call('/api/cj/kitchen/review', { cookie: support.cookie, json: { ids: ['x'], action: 'approve' } })).status, 403);
    assert.equal((await call('/api/cj/kitchen/categories', { cookie: support.cookie, method: 'PUT', json: { categoryIds: [CAT_CW] } })).status, 403);
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const page = await call('/cj/review', { cookie });
    assert.equal(page.status, 200);
    const summary = String(page.body).match(/data-testid="kitchen-selection-summary"[\s\S]*?<\/(p|div)>/)?.[0] ?? '';
    assert.match(summary, /Cookware/);
    assert.match(summary, /Kitchen Tools &amp; Gadgets/);
    assert.doesNotMatch(summary, /Drinkware|Kitchen Storage|Hoodies/);
  });

  test('refresh adds kitchen utensils for review only: nothing is published, items from other categories are dropped', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const res = await call('/api/cj/kitchen/refresh', { cookie, method: 'POST' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const r = res.body.data;
    assert.equal(r.outside, 1, 'the hoodie in the Kitchen Tools listing is dropped');
    assert.equal(r.added, 3);
    assert.deepEqual([...new Set(state.listCategories.slice(-4))].sort(), [CAT_CW, CAT_KT].sort(), 'only the kitchen categories are listed');
    assert.equal(await prisma.cjCandidate.count({ where: { pid: HPID } }), 0);
    for (const pid of [KPID1, KPID2, PID]) assert.equal((await candidate(pid)).status, 'PENDING');
    // Pending items are not products, so the shop cannot show them.
    for (const name of ['Mock Silicone Spatula', 'Mock Balloon Whisk']) assert.equal(await prisma.product.count({ where: { name: { startsWith: name } } }), 0);
    const shop = await fetch(`${STOREFRONT_URL}/shop?q=spatula`).then((x) => x.text());
    assert.doesNotMatch(shop, /Mock Silicone Spatula/);
    const page = await call('/cj/review', { cookie });
    assert.match(page.body, /Mock Silicone Spatula/);
    assert.match(page.body, /Mock Balloon Whisk/);
    assert.doesNotMatch(page.body, /Mock Cotton Hoodie/);
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'cj.kitchen.refresh' }, orderBy: { createdAt: 'desc' } });
    assert.match(audit?.summary ?? '', /Nothing was published/);
  });

  test('approving publishes the product in the shop; rejecting keeps it out, survives a refresh, and can be reopened', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const spatula = await candidate(KPID1);
    const whisk = await candidate(KPID2);
    const approve = await call('/api/cj/kitchen/review', { cookie, json: { ids: [spatula.id], action: 'approve' } });
    assert.equal(approve.status, 200, JSON.stringify(approve.body));
    assert.equal(approve.body.data[0].ok, true, JSON.stringify(approve.body));
    const approved = await candidate(KPID1);
    assert.equal(approved.status, 'APPROVED');
    assert.equal(approved.productIds.length, 1);
    const p = await prisma.product.findUniqueOrThrow({ where: { id: approved.productIds[0] } });
    assert.equal(p.status, 'ACTIVE');
    assert.equal(p.supplierSku, `${kitchenItems[KPID1].sku}-1`);
    assert.equal((await fetch(`${STOREFRONT_URL}/products/${p.slug}`)).status, 200);
    assert.match(await fetch(`${STOREFRONT_URL}/shop?q=spatula`).then((x) => x.text()), /Mock Silicone Spatula/);
    // Approving again does not duplicate.
    const again = await call('/api/cj/kitchen/review', { cookie, json: { ids: [spatula.id], action: 'approve' } });
    assert.equal(again.body.data[0].message, 'Already approved.');
    assert.equal(await prisma.product.count({ where: { supplierSku: p.supplierSku } }), 1);
    // An approved product cannot be "rejected" from here.
    assert.equal((await call('/api/cj/kitchen/review', { cookie, json: { ids: [spatula.id], action: 'reject' } })).body.data[0].ok, false);

    const reject = await call('/api/cj/kitchen/review', { cookie, json: { ids: [whisk.id], action: 'reject', note: 'Poor reviews' } });
    assert.equal(reject.body.data[0].ok, true);
    assert.equal((await candidate(KPID2)).status, 'REJECTED');
    assert.equal((await candidate(KPID2)).reviewNote, 'Poor reviews');
    assert.equal(await prisma.product.count({ where: { name: { startsWith: 'Mock Balloon Whisk' } } }), 0);
    assert.equal((await call('/api/cj/kitchen/review', { cookie, json: { ids: [whisk.id], action: 'approve' } })).body.data[0].ok, false, 'rejected items must be reopened first');
    assert.equal((await call('/api/cj/kitchen/refresh', { cookie, method: 'POST' })).status, 200);
    assert.equal((await candidate(KPID2)).status, 'REJECTED', 'a refresh never brings a rejected product back');
    assert.equal((await candidate(KPID1)).status, 'APPROVED');
    assert.equal((await call('/api/cj/kitchen/review', { cookie, json: { ids: [whisk.id], action: 'reopen' } })).body.data[0].ok, true);
    assert.equal((await candidate(KPID2)).status, 'PENDING');
    for (const action of ['cj.review.approve', 'cj.review.reject', 'cj.review.reopen']) assert.ok(await prisma.adminAuditLog.findFirst({ where: { action } }), action);
  });

  test('products outside the kitchen-utensil categories cannot be imported directly', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const res = await call('/api/cj/import', { cookie, json: { pid: HPID, vid: `${HPID}-V` } });
    assert.equal(res.status, 409);
    assert.match(JSON.stringify(res.body), /not in a kitchen-utensil category/);
    assert.equal(await prisma.product.count({ where: { name: { startsWith: 'Mock Cotton Hoodie' } } }), 0);
    assert.match((await call(`/cj/${HPID}`, { cookie })).body, /data-testid="not-kitchen"/);
  });

  test('in a real browser: reject, move back to review, then approve (with confirmation) publishes the whisk', { skip: pwSkip }, async () => {
    const pw = loadPlaywright()!;
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const browser = await pw.chromium.launch();
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const [name, ...rest] = cookie.split(';')[0].split('=');
      await ctx.addCookies([{ name, value: rest.join('='), url: new URL(ADMIN_URL).origin }]);
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e: Error) => errors.push(e.message));
      await page.goto(`${ADMIN_URL}/cj/review`);
      const card = page.locator(`[data-candidate="${KPID2}"]`);
      await card.waitFor();
      await card.getByTestId(`reject-${KPID2}`).click();
      await page.getByTestId('review-outcomes').getByText('Rejected.').waitFor();
      await card.waitFor({ state: 'detached' });
      assert.equal((await candidate(KPID2)).status, 'REJECTED');
      // Wait for each tab navigation (and the refresh after the previous action) to settle before acting.
      await page.getByTestId('tab-REJECTED').click();
      await page.waitForURL(/status=REJECTED/);
      await page.getByTestId('tab-REJECTED').and(page.locator('[aria-current="page"]')).waitFor();
      await page.waitForLoadState('networkidle');
      await page.locator(`[data-candidate="${KPID2}"]`).getByLabel('Select').check();
      await page.getByRole('button', { name: /Move back to review \(1\)/ }).click();
      await page.getByTestId('review-outcomes').getByText('Back in review.').waitFor().catch(async (e: Error) => {
        throw new Error(`${e.message}\nPage says: ${(await page.locator('main').innerText()).slice(0, 600)}`);
      });
      await page.getByTestId('tab-PENDING').click();
      await page.waitForURL(/status=PENDING/);
      await page.waitForLoadState('networkidle');
      // Cancelling the confirmation changes nothing.
      page.once('dialog', (d: any) => d.dismiss());
      await page.locator(`[data-candidate="${KPID2}"]`).getByTestId(`approve-${KPID2}`).click();
      await page.waitForTimeout(500);
      assert.equal((await candidate(KPID2)).status, 'PENDING');
      page.once('dialog', (d: any) => d.accept());
      await page.locator(`[data-candidate="${KPID2}"]`).getByTestId(`approve-${KPID2}`).click();
      await page.getByTestId('review-outcomes').getByText(/Published “Mock Balloon Whisk”/).waitFor({ timeout: 20_000 });
      const c = await candidate(KPID2);
      assert.equal(c.status, 'APPROVED');
      const p = await prisma.product.findUniqueOrThrow({ where: { id: c.productIds[0] } });
      assert.equal(p.status, 'ACTIVE');
      assert.equal((await fetch(`${STOREFRONT_URL}/products/${p.slug}`)).status, 200);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  test('a saved category selection limits the scan; the scheduled run only adds items for review and never approves', async () => {
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/cj/kitchen/categories', { cookie, method: 'PUT', json: { categoryIds: [CAT_HD] } })).status, 400, 'only categories from CJ that are kitchen-related');
    const saved = await call('/api/cj/kitchen/categories', { cookie, method: 'PUT', json: { categoryIds: [CAT_CW] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    state.listCategories = [];
    assert.equal((await call('/api/cj/kitchen/refresh', { cookie, method: 'POST' })).status, 200);
    assert.deepEqual([...new Set(state.listCategories)], [CAT_CW]);
    state.listCategories = [];
    const run = await fetch(`${STOREFRONT_URL}/admin/api/automation/run`, { method: 'POST', headers: { authorization: `Bearer ${process.env.AUTOMATION_SECRET}` } }).then((r) => r.json());
    const step = run.data.steps.find((x: { name: string }) => x.name === 'CJ kitchen utensils');
    assert.ok(step, JSON.stringify(run.data.steps));
    assert.deepEqual([...new Set(state.listCategories)], [CAT_CW]);
    assert.equal((await candidate(PID)).status, 'PENDING', 'automation never approves');
  });
});
