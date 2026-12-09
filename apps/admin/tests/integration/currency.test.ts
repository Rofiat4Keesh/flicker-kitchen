import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;

async function sf(path: string, json?: unknown) {
  const headers: Record<string, string> = { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
  if (json !== undefined) Object.assign(headers, { 'content-type': 'application/json', origin: SF_ORIGIN });
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: json !== undefined ? 'POST' : 'GET', headers, body: json !== undefined ? JSON.stringify(json) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => { ({ cookie: admin } = await loginAs('ADMIN')); });
after(async () => {
  await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { enabled: [], autoEnabled: false, useManual: { USD: true, GBP: true, EUR: true } } });
  await prisma.$disconnect();
});

describe('currency: staff-entered exchange rates and USD display', () => {
  test('no rate is assumed: USD display stays off until a rate is recorded', async () => {
    await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { usdDisplayEnabled: false } });
    const before = await sf('/api/currency');
    assert.equal(before.status, 200);
    assert.equal(before.body.data.usdEnabled, false);
    if ((await prisma.exchangeRate.count()) === 0) {
      assert.equal(before.body.data.rate, null);
      const r = await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { usdDisplayEnabled: true } });
      assert.equal(r.status, 409);
    }
  });

  test('rate validation, permissions and audit', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    for (const bad of [{ rate: '0', source: 'Bank quote', observedAt: today }, { rate: 'abc', source: 'Bank quote', observedAt: today }, { rate: '1500', source: '', observedAt: today }, { rate: '1500', source: 'Bank quote', observedAt: future }]) {
      assert.equal((await call('/api/currency/rates', { cookie: admin, json: bad })).status, 400, JSON.stringify(bad));
    }
    const { cookie: finance } = await loginAs('FINANCE_MANAGER');
    const ok = await call('/api/currency/rates', { cookie: finance, json: { rate: '1,234.5', source: 'Test bank quote', observedAt: today } });
    assert.equal(ok.status, 201);
    assert.equal(Number(ok.body.data.rate), 1234.5);
    assert.equal((await call('/currency', { cookie: finance })).status, 200);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/currency/rates', { cookie: pm, json: { rate: '1', source: 'x x x', observedAt: today } })).status, 403);
    assert.equal((await call('/api/currency/rates', { cookie: admin, json: { rate: '1300', source: 'Bank quote', observedAt: today }, origin: 'https://evil.example' })).status, 403);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityType: 'ExchangeRate', entityId: ok.body.data.id, action: 'currency.rate' } }));
  });

  test('orders snapshot the rate in effect; later rates never change them; amounts stay in the order currency', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await call('/api/currency/rates', { cookie: admin, json: { rate: '1500', source: 'Snapshot test source', observedAt: today } });
    assert.equal((await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { usdDisplayEnabled: true } })).status, 200);
    const cfg = await sf('/api/currency');
    assert.equal(cfg.body.data.usdEnabled, true);
    assert.equal(cfg.body.data.rate.ngnPerUsd, 1500);
    assert.equal(cfg.body.data.rate.source, 'Snapshot test source');

    const p = (await call('/api/products', { cookie: admin, json: { name: `Currency Pot ${uid()}`, priceAmount: '30000', status: 'ACTIVE', stockQuantity: 3 } })).body.data;
    const email = `cur-${uid()}@example.test`;
    const placed = await sf('/api/checkout', {
      idempotencyKey: randomUUID(), displayCurrency: 'USD', email, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', acceptTerms: true,
      address: { fullName: 'Ada Obi', phone: '+2348012345678', line1: '1 Road', city: 'Kubwa', state: 'Federal Capital Territory', country: 'Nigeria' },
      items: [{ productId: p.id, quantity: 1 }],
    });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.equal(order.currency, 'NGN');
    assert.equal(Number(order.total), 30000);
    assert.equal(Number(order.exchangeRateToNgn), 1);
    assert.equal(Number(order.usdRateAtOrder), 1500);
    assert.equal(order.exchangeRateSource, 'Snapshot test source');
    assert.equal(order.displayCurrency, 'USD');

    await call('/api/currency/rates', { cookie: admin, json: { rate: '1800', source: 'Later source', observedAt: today } });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.equal(Number(after.usdRateAtOrder), 1500, 'historical rate unchanged');
    assert.equal(Number(after.total), 30000, 'historical amount unchanged');
    const tracked = await sf('/api/track', { orderNumber: order.orderNumber, email });
    assert.equal(tracked.body.data.rateAtOrder.ngnPerUsd, 1500);
    assert.equal(tracked.body.data.total, 30000);
    assert.equal((await sf('/api/currency')).body.data.rate.ngnPerUsd, 1800);
    const history = await call('/api/currency/rates', { cookie: admin });
    assert.ok(history.body.data.length >= 3);

    await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { usdDisplayEnabled: false } });
    assert.equal((await sf('/api/currency')).body.data.usdEnabled, false);
  });
});

describe('currency: GBP/EUR, automatic rates and manual overrides', () => {
  let provider: Server;
  let providerBody: unknown = null;
  let providerStatus = 200;
  let hits = 0;
  before(async () => {
    provider = createServer((req, res) => {
      hits++;
      res.writeHead(providerStatus, { 'content-type': 'application/json' });
      res.end(JSON.stringify(providerBody));
    });
    await new Promise<void>((r) => provider.listen(Number(process.env.FX_MOCK_PORT ?? 3199), '127.0.0.1', r));
  });
  after(async () => {
    await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { enabled: [], autoEnabled: false, useManual: { USD: true, GBP: true, EUR: true } } });
    await new Promise((r) => provider.close(r));
  });
  const today = () => new Date().toISOString().slice(0, 10);

  test('manual GBP and EUR rates; a currency cannot be shown without a rate', async () => {
    await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { enabled: [], autoEnabled: false } });
    const hasEur = await prisma.exchangeRate.count({ where: { baseCurrency: 'EUR' } });
    if (!hasEur) assert.equal((await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { enabled: ['EUR'] } })).status, 409);
    assert.equal((await call('/api/currency/rates', { cookie: admin, json: { currency: 'JPY', rate: '10', source: 'Bank quote', observedAt: today() } })).status, 400);
    const gbp = await call('/api/currency/rates', { cookie: admin, json: { currency: 'GBP', rate: '2100', source: 'Manual GBP quote', observedAt: today() } });
    assert.equal(gbp.status, 201);
    assert.equal((await call('/api/currency/rates', { cookie: admin, json: { currency: 'EUR', rate: '1750', source: 'Manual EUR quote', observedAt: today() } })).status, 201);
    assert.equal((await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { enabled: ['GBP', 'EUR'] } })).status, 200);
    const cfg = (await sf('/api/currency')).body.data;
    assert.deepEqual(cfg.currencies, ['GBP', 'EUR']);
    assert.equal(cfg.rates.GBP.ngnPer, 2100);
    assert.equal(cfg.rates.GBP.kind, 'MANUAL');
    assert.equal(cfg.rates.EUR.ngnPer, 1750);
    assert.equal(cfg.rates.USD, undefined, 'rates for currencies not offered are not sent');
  });

  test('automatic update from the provider; manual rate overrides it unless staff choose automatic', async () => {
    providerBody = { result: 'success', base_code: 'NGN', time_last_update_unix: Math.floor(Date.now() / 1000) - 3600, rates: { USD: 1 / 1600, GBP: 1 / 2050, EUR: 1 / 1720 } };
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/currency/refresh', { cookie: pm, json: {} })).status, 403);
    const r = await call('/api/currency/refresh', { cookie: admin, json: {} });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(hits >= 1);
    const recorded = Object.fromEntries(r.body.data.recorded.map((x: { currency: string; rate: number }) => [x.currency, x.rate]));
    assert.equal(recorded.USD, 1600);
    assert.equal(recorded.GBP, 2050);
    const autoRow = await prisma.exchangeRate.findFirstOrThrow({ where: { baseCurrency: 'GBP', kind: 'AUTOMATIC' }, orderBy: { createdAt: 'desc' } });
    assert.equal(Number(autoRow.rate), 2050);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'currency.autoRefresh' }, orderBy: { createdAt: 'desc' } }));

    // Manual GBP rate (2100) still wins by default.
    assert.equal((await sf('/api/currency')).body.data.rates.GBP.ngnPer, 2100);
    // Staff choose the automatic rate for GBP.
    assert.equal((await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { useManual: { GBP: false } } })).status, 200);
    let cfg = (await sf('/api/currency')).body.data;
    assert.equal(cfg.rates.GBP.ngnPer, 2050);
    assert.equal(cfg.rates.GBP.kind, 'AUTOMATIC');
    // Recording a new manual rate turns the override back on.
    assert.equal((await call('/api/currency/rates', { cookie: admin, json: { currency: 'GBP', rate: '2120', source: 'Manual GBP quote 2', observedAt: today() } })).status, 201);
    cfg = (await sf('/api/currency')).body.data;
    assert.equal(cfg.rates.GBP.ngnPer, 2120);
    assert.equal(cfg.rates.GBP.kind, 'MANUAL');
  });

  test('automatic update guards: implausible jumps are skipped, provider errors are reported and nothing changes', async () => {
    const before = await prisma.exchangeRate.count({ where: { kind: 'AUTOMATIC' } });
    providerBody = { result: 'success', base_code: 'NGN', rates: { USD: 1 / 4000, GBP: 1 / 2060 } };
    const r = await call('/api/currency/refresh', { cookie: admin, json: {} });
    assert.equal(r.status, 200);
    assert.ok(r.body.data.skipped.some((s: string) => s.startsWith('USD')), 'USD +150% skipped');
    assert.deepEqual(r.body.data.recorded.map((x: { currency: string }) => x.currency), ['GBP']);
    assert.equal(await prisma.exchangeRate.count({ where: { kind: 'AUTOMATIC' } }), before + 1);

    providerStatus = 500;
    const failed = await call('/api/currency/refresh', { cookie: admin, json: {} });
    assert.equal(failed.status, 502);
    assert.match(failed.body.data.error, /HTTP 500/);
    providerStatus = 200;
    providerBody = { result: 'success', base_code: 'USD', rates: { NGN: 1600 } };
    assert.equal((await call('/api/currency/refresh', { cookie: admin, json: {} })).status, 502);
    assert.equal(await prisma.exchangeRate.count({ where: { kind: 'AUTOMATIC' } }), before + 1);
    const page = await call('/currency', { cookie: admin });
    assert.equal(page.status, 200);
  });

  test('GBP display on an order: charged in NGN, all offered rates snapshotted', async () => {
    const p = (await call('/api/products', { cookie: admin, json: { name: `GBP Pan ${uid()}`, priceAmount: '42000', status: 'ACTIVE', stockQuantity: 2 } })).body.data;
    const email = `gbp-${uid()}@example.test`;
    const placed = await sf('/api/checkout', {
      idempotencyKey: randomUUID(), displayCurrency: 'GBP', email, firstName: 'Tolu', lastName: 'Ade', phone: '+2348012345679', acceptTerms: true,
      address: { fullName: 'Tolu Ade', phone: '+2348012345679', line1: '2 Road', city: 'Ikeja', state: 'Lagos', country: 'Nigeria' },
      items: [{ productId: p.id, quantity: 1 }],
    });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.equal(order.currency, 'NGN');
    assert.equal(order.displayCurrency, 'GBP');
    assert.equal(order.paymentStatus, 'UNPAID');
    const snap = order.exchangeRatesAtOrder as Record<string, { ngnPer: number }>;
    assert.equal(snap.GBP.ngnPer, 2120);
    const tracked = await sf('/api/track', { orderNumber: order.orderNumber, email });
    assert.equal(tracked.body.data.displayRate.currency, 'GBP');
    assert.equal(tracked.body.data.displayRate.ngnPer, 2120);
  });
});
