import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, PNG_BYTES, prisma, uid } from './helpers';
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
const state = { tokenCalls: 0, unauthorised: 0, priceA: 10, stockA: 120, lastQuery: '' };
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
      const known = url.searchParams.get('pid') === PID || [SKU_A, SKU_B].includes(url.searchParams.get('variantSku') ?? '');
      if (!known) return res.end(JSON.stringify({ code: 1602001, result: false, message: 'Product not found', data: null }));
      return res.end(ok(product()));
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
    assert.equal(state.tokenCalls, 1, 'token is reused');
    const support = await loginAs('SUPPORT_STAFF');
    assert.match((await call('/cj', { cookie: support.cookie })).headers.get('location') ?? '', /\/admin\/forbidden$/);
    assert.equal((await call('/api/cj/import', { cookie: support.cookie, json: { pid: PID, vid: 'VID-A' } })).status, 403);
    assert.equal((await call('/api/cj/sync', { cookie: support.cookie, method: 'POST' })).status, 403);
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

  test('import creates a Draft product priced at CJ cost + 10% in naira, with stock, weight, size and copied images; no duplicates', async () => {
    const fin = await loginAs('FINANCE_MANAGER');
    const today = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
    assert.equal((await call('/api/currency/rates', { cookie: fin.cookie, json: { rate: '1500', source: 'CJ test rate', observedAt: today } })).status, 201);
    const rate = await usdRate();
    assert.ok(rate);
    const { cookie } = await loginAs('PRODUCT_MANAGER');
    const res = await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-A' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const p = await prisma.product.findUniqueOrThrow({ where: { id: res.body.data.id }, include: { images: true, supplier: true } });
    assert.equal(p.status, 'DRAFT');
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
    // Not in the shop until staff publish it.
    assert.equal((await call(`/products/${p.id}`, { cookie })).status, 200);
    const again = await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'VID-A' } });
    assert.equal(again.status, 409);
    assert.equal(again.body.fieldErrors.productId[0], p.id);
    assert.equal((await call('/api/cj/import', { cookie, json: { pid: PID, vid: 'NOPE' } })).status, 404);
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
