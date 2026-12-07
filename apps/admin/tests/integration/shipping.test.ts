import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;
const zoneIds: string[] = [];

async function sf(path: string, json?: unknown) {
  const headers: Record<string, string> = { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` };
  if (json !== undefined) Object.assign(headers, { 'content-type': 'application/json', origin: SF_ORIGIN });
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: json !== undefined ? 'POST' : 'GET', headers, body: json !== undefined ? JSON.stringify(json) : undefined });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body };
}

before(async () => { ({ cookie: admin } = await loginAs('ADMIN')); });
after(async () => {
  for (const id of zoneIds) await call(`/api/shipping/zones/${id}`, { cookie: admin, method: 'DELETE' }).catch(() => undefined);
  await prisma.$disconnect();
});

describe('shipping: hybrid zone + weight delivery fees', () => {
  test('zone management: validation, permissions, one active zone per state, audit', async () => {
    const name = `Test Zone ${uid()}`;
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name, states: ['Atlantis'] } })).status, 400, 'only Nigerian states');
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name, states: [] } })).status, 400);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/shipping/zones', { cookie: pm })).status, 403);
    assert.equal((await call('/api/shipping/zones', { cookie: pm, json: { name, states: ['Kwara'] } })).status, 403);

    const { cookie: om } = await loginAs('ORDER_MANAGER');
    const created = await call('/api/shipping/zones', {
      cookie: om,
      json: { name, states: ['Kwara', 'Ekiti'], estimate: '3–5 working days (test)', baseFee: '2,500', perKgFee: '400', includedKg: '2', volumetricDivisor: 5000 },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    zoneIds.push(created.body.data.id);
    assert.equal(Number(created.body.data.baseFee), 2500);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'shipping.zoneCreate', entityId: created.body.data.id } }));

    const clash = await call('/api/shipping/zones', { cookie: admin, json: { name: `Other ${uid()}`, states: ['Ekiti', 'Bayelsa'] } });
    assert.equal(clash.status, 409);
    assert.match(clash.body.error, /Ekiti/);
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name, states: ['Bayelsa'] } })).status, 409, 'unique name');

    // Inactive zones may overlap; activating one that overlaps is refused.
    const inactive = await call('/api/shipping/zones', { cookie: admin, json: { name: `Inactive ${uid()}`, states: ['Ekiti'], isActive: false, baseFee: '1' } });
    assert.equal(inactive.status, 201);
    zoneIds.push(inactive.body.data.id);
    assert.equal((await call(`/api/shipping/zones/${inactive.body.data.id}`, { cookie: admin, method: 'PATCH', json: { name: inactive.body.data.name, states: ['Ekiti'], isActive: true, baseFee: '1' } })).status, 409);

    const page = await call('/shipping', { cookie: admin });
    assert.equal(page.status, 200);
    assert.match(typeof page.body === 'string' ? page.body : '', new RegExp(name));
  });

  test('quote API and checkout: fee from zone + chargeable weight, estimate shown exactly as entered, order stays Pending/Unpaid', async () => {
    const light = (await call('/api/products', { cookie: admin, json: { name: `Ship Light ${uid()}`, priceAmount: '10000', status: 'ACTIVE', stockQuantity: 10, weightKg: '1.5' } })).body.data;
    const bulky = (await call('/api/products', { cookie: admin, json: { name: `Ship Bulky ${uid()}`, priceAmount: '20000', status: 'ACTIVE', stockQuantity: 10, weightKg: '1', lengthCm: '50', widthCm: '40', heightCm: '30' } })).body.data;
    const unweighed = (await call('/api/products', { cookie: admin, json: { name: `Ship NoWeight ${uid()}`, priceAmount: '5000', status: 'ACTIVE', stockQuantity: 10 } })).body.data;
    assert.ok(light?.id && bulky?.id && unweighed?.id);
    assert.equal(Number((await prisma.product.findUniqueOrThrow({ where: { id: bulky.id } })).lengthCm), 50);
    // Dimensions are all-or-none.
    assert.equal((await call('/api/products', { cookie: admin, json: { name: `Bad dims ${uid()}`, priceAmount: '100', lengthCm: '10' } })).status, 400);

    // 1.5 + 12 (volumetric 50×40×30/5000) = 13.5 kg; 2500 + 400 × 11.5 = 7100
    const q = await sf('/api/shipping/quote', { state: 'Kwara', items: [{ productId: light.id, quantity: 1 }, { productId: bulky.id, quantity: 1 }] });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.equal(q.body.data.status, 'QUOTED');
    assert.equal(q.body.data.fee, 7100);
    assert.equal(q.body.data.chargeableKg, 13.5);
    assert.equal(q.body.data.estimate, '3–5 working days (test)');

    const tbcWeight = await sf('/api/shipping/quote', { state: 'Kwara', items: [{ productId: unweighed.id, quantity: 1 }] });
    assert.equal(tbcWeight.body.data.status, 'TO_BE_CONFIRMED');
    assert.equal(tbcWeight.body.data.reason, 'MISSING_WEIGHT');
    const tbcZone = await sf('/api/shipping/quote', { state: 'Zamfara', items: [{ productId: light.id, quantity: 1 }] });
    assert.equal(tbcZone.body.data.reason, 'NO_ZONE');
    assert.equal(tbcZone.body.data.estimate, null, 'no estimate is invented');
    assert.equal((await sf('/api/shipping/quote', { state: 'London', items: [{ productId: light.id, quantity: 1 }] })).status, 400);

    const email = `ship-${uid()}@example.test`;
    const base = { displayCurrency: 'NGN', email, firstName: 'Ngozi', lastName: 'Eze', phone: '+2348012345670', acceptTerms: true };
    const placed = await sf('/api/checkout', {
      ...base, idempotencyKey: randomUUID(),
      address: { fullName: 'Ngozi Eze', phone: '+2348012345670', line1: '3 Road', city: 'Ilorin', state: 'Kwara', country: 'Nigeria' },
      items: [{ productId: light.id, quantity: 1 }, { productId: bulky.id, quantity: 1 }],
    });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.equal(Number(order.subtotal), 30000);
    assert.equal(Number(order.shippingAmount), 7100);
    assert.equal(Number(order.total), 37100);
    assert.equal(order.shippingMethod, 'ZONE_RATE');
    assert.equal(order.shippingEstimate, '3–5 working days (test)');
    assert.equal(Number(order.shippingChargeableKg), 13.5);
    assert.equal(order.status, 'PENDING');
    assert.equal(order.paymentStatus, 'UNPAID');

    const tracked = await sf('/api/track', { orderNumber: order.orderNumber, email });
    assert.equal(tracked.status, 200);
    assert.equal(tracked.body.data.shippingEstimate, '3–5 working days (test)');
    assert.equal(tracked.body.data.total, 37100);

    const tbc = await sf('/api/checkout', {
      ...base, idempotencyKey: randomUUID(),
      address: { fullName: 'Ngozi Eze', phone: '+2348012345670', line1: '3 Road', city: 'Gusau', state: 'Zamfara', country: 'Nigeria' },
      items: [{ productId: light.id, quantity: 2 }],
    });
    assert.equal(tbc.status, 201, JSON.stringify(tbc.body));
    const o2 = await prisma.order.findUniqueOrThrow({ where: { orderNumber: tbc.body.data.orderNumber } });
    assert.equal(Number(o2.shippingAmount), 0);
    assert.equal(Number(o2.total), 20000);
    assert.equal(o2.shippingMethod, 'TO_BE_CONFIRMED');
    assert.equal(o2.shippingEstimate, null);

    const adminOrder = await call(`/orders/${order.id}`, { cookie: admin });
    assert.equal(adminOrder.status, 200);

    // Product page offers the delivery check; the admin can delete the zone (orders keep their snapshot).
    const del = await call(`/api/shipping/zones/${zoneIds[0]}`, { cookie: admin, method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).shippingEstimate, '3–5 working days (test)');
    assert.equal((await sf('/api/shipping/quote', { state: 'Kwara', items: [{ productId: light.id, quantity: 1 }] })).body.data.reason, 'NO_ZONE');
  });

  test('zone template: six inactive zones without fees, idempotent, customers unaffected', async () => {
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/shipping/zones/template', { cookie: pm, json: {} })).status, 403);
    const r = await call('/api/shipping/zones/template', { cookie: admin, json: {} });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.data.created, ['North Central', 'North East', 'North West', 'South East', 'South South', 'South West']);
    const zones = await prisma.shippingZone.findMany({ where: { name: { in: r.body.data.created } } });
    zoneIds.push(...zones.map((z) => z.id));
    assert.equal(zones.length, 6);
    for (const z of zones) {
      assert.equal(z.isActive, false);
      assert.equal(z.baseFee, null);
      assert.equal(z.perKgFee, null);
      assert.equal(z.estimate, null);
    }
    assert.equal(zones.reduce((n, z) => n + z.states.length, 0), 37);
    assert.deepEqual((await call('/api/shipping/zones/template', { cookie: admin, json: {} })).body.data.created, [], 'idempotent');
    const p = (await call('/api/products', { cookie: admin, json: { name: `Tpl ${uid()}`, priceAmount: '1000', status: 'ACTIVE', stockQuantity: 1, weightKg: '1' } })).body.data;
    assert.equal((await sf('/api/shipping/quote', { state: 'Oyo', items: [{ productId: p.id, quantity: 1 }] })).body.data.reason, 'NO_ZONE', 'inactive template zones are not used');
  });

  test('admin products: publish toggle shows/hides a product in the shop', async () => {
    const p = (await call('/api/products', { cookie: admin, json: { name: `Toggle Pot ${uid()}`, priceAmount: '9000', stockQuantity: 2 } })).body.data;
    assert.equal(p.status, 'DRAFT');
    assert.equal((await sf(`/products/${p.slug}`)).status, 404);
    const { cookie: support } = await loginAs('SUPPORT_STAFF');
    assert.equal((await call(`/api/products/${p.id}/status`, { cookie: support, method: 'PUT', json: { status: 'ACTIVE' } })).status, 403);
    assert.equal((await call(`/api/products/${p.id}/status`, { cookie: admin, method: 'PUT', json: { status: 'NOPE' } })).status, 400);
    assert.equal((await call(`/api/products/${p.id}/status`, { cookie: admin, method: 'PUT', json: { status: 'ACTIVE' } })).status, 200);
    assert.equal((await sf(`/products/${p.slug}`)).status, 200);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'product.status', entityId: p.id } }));
    assert.equal((await call(`/api/products/${p.id}/status`, { cookie: admin, method: 'PUT', json: { status: 'ARCHIVED' } })).status, 200);
    assert.equal((await sf(`/products/${p.slug}`)).status, 404);
  });
});
