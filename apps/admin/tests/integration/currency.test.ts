import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;

async function sf(path: string, json?: unknown) {
  const headers: Record<string, string> = { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
  if (json !== undefined) Object.assign(headers, { 'content-type': 'application/json', origin: SF_ORIGIN });
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: json !== undefined ? 'POST' : 'GET', headers, body: json !== undefined ? JSON.stringify(json) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => { ({ cookie: admin } = await loginAs('ADMIN')); });
after(async () => {
  await call('/api/currency/settings', { cookie: admin, method: 'PUT', json: { usdDisplayEnabled: false } });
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
