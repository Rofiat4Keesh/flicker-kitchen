import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;
const zoneIds: string[] = [];

async function sf(path: string, json?: unknown) {
  const headers: Record<string, string> = { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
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

describe('shipping: approved Nigerian zones, weight bands, international, parcels', () => {
  const email = () => `ship-${uid()}@example.test`;
  const buyer = { displayCurrency: 'NGN', firstName: 'Ngozi', lastName: 'Eze', phone: '+2348012345670', acceptTerms: true };
  const ng = (state: string, city = 'Town') => ({ fullName: 'Ngozi Eze', phone: '+2348012345670', line1: '3 Road', city, state, country: 'NG' });
  let light: { id: string }; let bulky: { id: string }; let heavy: { id: string }; let unweighed: { id: string };

  before(async () => {
    const mk = async (json: object) => (await call('/api/products', { cookie: admin, json: { status: 'ACTIVE', stockQuantity: 50, ...json } })).body.data;
    light = await mk({ name: `Ship Light ${uid()}`, priceAmount: '10000', weightKg: '1.5' });
    bulky = await mk({ name: `Ship Bulky ${uid()}`, priceAmount: '20000', weightKg: '1', lengthCm: '50', widthCm: '40', heightCm: '30' });
    heavy = await mk({ name: `Ship Heavy ${uid()}`, priceAmount: '30000', weightKg: '21' });
    unweighed = await mk({ name: `Ship NoWeight ${uid()}`, priceAmount: '5000' });
    assert.ok(light?.id && bulky?.id && heavy?.id && unweighed?.id);
  });

  test('start-up applies the seven approved zones: every state exactly once, fees and estimates as approved', async () => {
    const zones = await prisma.shippingZone.findMany({ where: { kind: 'DOMESTIC', isActive: true }, orderBy: { sortOrder: 'asc' } });
    const expected: [string, number, string][] = [
      ['Lagos', 4000, '1–3 business days'], ['Ogun', 5000, '2–4 business days'], ['Southwest', 7500, '2–5 business days'],
      ['Abuja/FCT', 10000, '3–6 business days'], ['South-South & Southeast', 12500, '4–7 business days'],
      ['North Central', 12500, '4–7 business days'], ['Northwest & Northeast', 15000, '5–10 business days'],
    ];
    assert.deepEqual(zones.map((z) => [z.name, Number(z.baseFee), z.estimate]), expected);
    const states = zones.flatMap((z) => z.states);
    assert.equal(states.length, 37);
    assert.equal(new Set(states).size, 37, 'no state in two zones');
    assert.ok(zones.every((z) => z.rateMode === 'WEIGHT_BANDS' && z.volumetricDivisor === 5000 && !z.expressEnabled));
    assert.ok(await prisma.storeSetting.findUnique({ where: { key: 'shipping.approvedConfig' } }));
    const settings = await call('/api/shipping/settings', { cookie: admin });
    assert.deepEqual(settings.body.data.bands, [{ upToKg: 2, multiplier: 1 }, { upToKg: 5, multiplier: 1.5 }, { upToKg: 10, multiplier: 2 }, { upToKg: 20, multiplier: 3 }]);
    const page = await call('/shipping', { cookie: admin });
    assert.equal(page.status, 200);
    assert.match(page.body, /data-testid="approved-zones"/);
  });

  test('audit: all 36 states and the FCT get their zone fee, estimate and NGN currency; variants and USD-priced products too', async () => {
    const { APPROVED_NIGERIA_ZONES, NIGERIAN_STATES } = await import('@flicker/db/shipping');
    const usd = (await call('/api/products', { cookie: admin, json: { name: `USD Kettle ${uid()}`, priceAmount: '25', priceCurrency: 'USD', status: 'ACTIVE', stockQuantity: 5, weightKg: '1' } })).body.data;
    assert.ok(usd?.id);
    let checked = 0;
    for (const z of APPROVED_NIGERIA_ZONES) {
      for (const state of z.states) {
        for (const productId of [light.id, usd.id]) {
          const q = await sf('/api/shipping/quote', { country: 'NG', state, items: [{ productId, quantity: 1 }] });
          assert.equal(q.status, 200, `${state}: ${JSON.stringify(q.body)}`);
          assert.deepEqual([q.body.data.status, q.body.data.fee, q.body.data.estimate, q.body.data.zoneName, q.body.data.currency], ['QUOTED', z.baseFee, z.estimate, z.name, 'NGN'], state);
        }
        checked++;
      }
    }
    assert.equal(checked, NIGERIAN_STATES.length);
    assert.equal(checked, 37);
    for (const v of ['FCT', 'Abuja', 'akwa-ibom', 'Cross River State']) {
      const q = await sf('/api/shipping/quote', { country: 'NG', state: v, items: [{ productId: light.id, quantity: 1 }] });
      assert.equal(q.body.data.status, 'QUOTED', v);
    }
    const page = await call('/shipping', { cookie: admin });
    assert.match(page.body, /State check: 37 of 37 priced at checkout/);
    // A saved "FCT" address is stored with the official spelling and priced.
    const placed = await sf('/api/checkout', { displayCurrency: 'USD', email: `fct-${uid()}@example.test`, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345672', acceptTerms: true, idempotencyKey: randomUUID(), address: { fullName: 'Ada Obi', phone: '+2348012345672', line1: '2 Close', city: 'Kubwa', state: 'FCT', country: 'NG' }, items: [{ productId: usd.id, quantity: 1 }] });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.equal((o.shippingAddress as { state: string }).state, 'Federal Capital Territory');
    assert.deepEqual([o.shippingMethod, Number(o.shippingAmount), o.shippingEstimate], ['ZONE_RATE', 10000, '3–6 business days']);
  });

  test('start-up repair: a database left with unpriced states gets the approved zones back once; complete setups are kept', async () => {
    const { ensureShippingDefaults, APPROVED_CONFIG_KEY } = await import('../../src/server/shipping');
    const ogun = await prisma.shippingZone.findFirstOrThrow({ where: { name: 'Ogun' } });
    const lagos = await prisma.shippingZone.findFirstOrThrow({ where: { name: 'Lagos' } });
    // Older database: version 1 marker, Ogun switched off, Lagos without a fee.
    await prisma.storeSetting.update({ where: { key: APPROVED_CONFIG_KEY }, data: { value: { version: 1 } } });
    await prisma.shippingZone.update({ where: { id: ogun.id }, data: { isActive: false } });
    await prisma.shippingZone.update({ where: { id: lagos.id }, data: { baseFee: null } });
    assert.equal((await sf('/api/shipping/quote', { country: 'NG', state: 'Ogun', items: [{ productId: light.id, quantity: 1 }] })).body.data.reason, 'NO_ZONE');
    assert.match((await call('/shipping', { cookie: admin })).body, /2 without a rate/);
    const r = await ensureShippingDefaults();
    assert.equal(r.applied, true);
    assert.deepEqual((r as { repairedStates: string[] }).repairedStates, ['Lagos', 'Ogun']);
    assert.equal((await sf('/api/shipping/quote', { country: 'NG', state: 'Ogun', items: [{ productId: light.id, quantity: 1 }] })).body.data.fee, 5000);
    assert.equal((await sf('/api/shipping/quote', { country: 'NG', state: 'Lagos', items: [{ productId: light.id, quantity: 1 }] })).body.data.fee, 4000);
    assert.equal((await ensureShippingDefaults()).applied, false, 'runs once');
    // A complete staff configuration on an older marker is kept (only the marker is updated).
    await prisma.storeSetting.update({ where: { key: APPROVED_CONFIG_KEY }, data: { value: { version: 1 } } });
    await prisma.shippingZone.update({ where: { id: lagos.id }, data: { baseFee: 4500 } });
    assert.deepEqual(await ensureShippingDefaults(), { applied: false, reason: 'all states priced' });
    assert.equal(Number((await prisma.shippingZone.findUniqueOrThrow({ where: { id: lagos.id } })).baseFee), 4500);
    await prisma.shippingZone.update({ where: { id: lagos.id }, data: { baseFee: 4000 } });
  });

  test('quotes: base × band multiplier on chargeable weight; oversize and missing weight are quoted by staff', async () => {
    const quote = (state: string, items: { productId: string; quantity: number }[]) => sf('/api/shipping/quote', { country: 'NG', state, items });
    const a = await quote('Lagos', [{ productId: light.id, quantity: 1 }]); // 1.5 kg → ×1
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.deepEqual([a.body.data.status, a.body.data.fee, a.body.data.estimate, a.body.data.zoneName], ['QUOTED', 4000, '1–3 business days', 'Lagos']);
    assert.equal((await quote('Lagos', [{ productId: light.id, quantity: 2 }])).body.data.fee, 6000, '3 kg → ×1.5');
    // 1.5 + max(1, 50×40×30/5000 = 12) = 13.5 kg → ×3 in Kano (₦15,000)
    const b = await quote('Kano', [{ productId: light.id, quantity: 1 }, { productId: bulky.id, quantity: 1 }]);
    assert.equal(b.body.data.chargeableKg, 13.5);
    assert.equal(b.body.data.fee, 45000);
    assert.equal(b.body.data.estimate, '5–10 business days');
    assert.equal((await quote('Federal Capital Territory', [{ productId: light.id, quantity: 4 }])).body.data.fee, 20000, '6 kg → ×2');
    const over = await quote('Oyo', [{ productId: heavy.id, quantity: 1 }]);
    assert.deepEqual([over.body.data.status, over.body.data.reason], ['TO_BE_CONFIRMED', 'OVERSIZE']);
    assert.equal(over.body.data.fee ?? null, null);
    const noWeight = await quote('Oyo', [{ productId: unweighed.id, quantity: 1 }]);
    assert.equal(noWeight.body.data.reason, 'MISSING_WEIGHT');
    assert.equal((await sf('/api/shipping/quote', { country: 'NG', state: 'London', items: [{ productId: light.id, quantity: 1 }] })).status, 400);
  });

  test('checkout charges the quoted fee once; oversize orders await a staff quotation that updates the total', async () => {
    const e1 = email();
    const placed = await sf('/api/checkout', { ...buyer, email: e1, idempotencyKey: randomUUID(), address: ng('Kano', 'Kano'), items: [{ productId: light.id, quantity: 1 }, { productId: bulky.id, quantity: 1 }] });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.deepEqual([Number(order.subtotal), Number(order.shippingAmount), Number(order.total)], [30000, 45000, 75000]);
    assert.deepEqual([order.shippingMethod, order.shippingEstimate, order.shippingCountry, order.deliveryOption], ['ZONE_RATE', '5–10 business days', 'NG', 'STANDARD']);
    assert.equal(Number(order.shippingChargeableKg), 13.5);
    assert.deepEqual([order.status, order.paymentStatus], ['PENDING', 'UNPAID']);
    assert.equal((await call(`/api/orders/${order.id}/shipping-quote`, { cookie: admin, json: { amount: '1000' } })).status, 409, 'a zone-rated fee is not re-quoted');

    const e2 = email();
    const big = await sf('/api/checkout', { ...buyer, email: e2, idempotencyKey: randomUUID(), address: ng('Oyo', 'Ibadan'), items: [{ productId: heavy.id, quantity: 1 }] });
    assert.equal(big.status, 201, JSON.stringify(big.body));
    const o2 = await prisma.order.findUniqueOrThrow({ where: { orderNumber: big.body.data.orderNumber } });
    assert.deepEqual([o2.shippingMethod, Number(o2.shippingAmount), Number(o2.total)], ['QUOTE_REQUESTED', 0, 30000]);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call(`/api/orders/${o2.id}/shipping-quote`, { cookie: pm, json: { amount: '9000' } })).status, 403);
    assert.equal((await call(`/api/orders/${o2.id}/shipping-quote`, { cookie: admin, json: { amount: '-5' } })).status, 400);
    const q = await call(`/api/orders/${o2.id}/shipping-quote`, { cookie: admin, json: { amount: '22,500', note: 'Courier quote for 21 kg' } });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    const o2b = await prisma.order.findUniqueOrThrow({ where: { id: o2.id } });
    assert.deepEqual([o2b.shippingMethod, Number(o2b.shippingAmount), Number(o2b.total)], ['STAFF_QUOTED', 22500, 52500]);
    assert.ok(o2b.shippingQuotedAt && o2b.shippingQuotedByName);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'order.shippingQuote', entityId: o2.id } }));
    const tracked = await sf('/api/track', { orderNumber: o2.orderNumber, email: e2 });
    assert.equal(tracked.body.data.total, 52500);
  });

  test('provisional international rate: created at start-up for all other countries, charged at checkout, overridable by staff', async () => {
    const { PROVISIONAL_INTERNATIONAL } = await import('@flicker/db/shipping');
    const zone = await prisma.shippingZone.findUniqueOrThrow({ where: { name: PROVISIONAL_INTERNATIONAL.name } });
    assert.deepEqual([zone.kind, zone.countries, zone.rateMode, Number(zone.baseFee), Number(zone.perKgFee), Number(zone.includedKg), zone.estimate, zone.isActive, zone.expressEnabled],
      ['INTERNATIONAL', [], 'PER_KG', 42000, 21000, 2, '10–20 business days (provisional rate)', true, false]);
    assert.match(zone.description ?? '', /Jumia Global/);
    assert.match(zone.description ?? '', /Not a verified courier rate/);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityId: zone.id, action: 'shipping.zoneCreate', summary: { contains: 'Provisional' } } }));

    // Every country gets the rate: 1.5 kg = first 2 kg; the bulky item is 12 kg volumetric = 42,000 + 10 × 21,000.
    for (const country of ['GB', 'US', 'GH', 'ZA', 'AE', 'CA']) {
      const q = await sf('/api/shipping/quote', { country, state: '', items: [{ productId: light.id, quantity: 1 }] });
      assert.deepEqual([q.body.data.status, q.body.data.fee, q.body.data.currency, q.body.data.zoneName, q.body.data.estimate, q.body.data.international],
        ['QUOTED', 42000, 'NGN', PROVISIONAL_INTERNATIONAL.name, '10–20 business days (provisional rate)', true], country);
    }
    assert.equal((await sf('/api/shipping/quote', { country: 'GB', state: '', items: [{ productId: bulky.id, quantity: 1 }] })).body.data.fee, 252000);
    const noWeight = await sf('/api/shipping/quote', { country: 'GB', state: '', items: [{ productId: unweighed.id, quantity: 1 }] });
    assert.deepEqual([noWeight.body.data.status, noWeight.body.data.reason], ['TO_BE_CONFIRMED', 'MISSING_WEIGHT']);

    const intlGb = { fullName: 'Ada Obi', phone: '+447700900123', line1: '1 High Street', city: 'London', state: 'London', postalCode: 'SW1A 1AA', country: 'GB' };
    const placed = await sf('/api/checkout', { ...buyer, email: email(), idempotencyKey: randomUUID(), address: intlGb, items: [{ productId: light.id, quantity: 2 }] });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    // 2 × 1.5 kg = 3 kg → 42,000 + 1 × 21,000.
    assert.deepEqual([o.shippingCountry, o.shippingMethod, Number(o.shippingAmount), Number(o.total), o.shippingEstimate], ['GB', 'ZONE_RATE', 63000, 83000, '10–20 business days (provisional rate)']);

    // Only one "all other countries" zone; a zone listing a country takes priority over it.
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name: `Rest ${uid()}`, kind: 'INTERNATIONAL', allOtherCountries: true, baseFee: '1' } })).status, 409);
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name: `Empty ${uid()}`, kind: 'INTERNATIONAL', baseFee: '1' } })).status, 400, 'countries or all other countries required');
    const za = await call('/api/shipping/zones', { cookie: admin, json: { name: `South Africa ${uid()}`, kind: 'INTERNATIONAL', countries: ['ZA'], rateMode: 'PER_KG', baseFee: '30000', estimate: '7–12 business days (test)' } });
    assert.equal(za.status, 201, JSON.stringify(za.body));
    zoneIds.push(za.body.data.id);
    assert.equal((await sf('/api/shipping/quote', { country: 'ZA', state: '', items: [{ productId: light.id, quantity: 1 }] })).body.data.fee, 30000);
    assert.equal((await sf('/api/shipping/quote', { country: 'GB', state: '', items: [{ productId: light.id, quantity: 1 }] })).body.data.fee, 42000);
    await call(`/api/shipping/zones/${za.body.data.id}`, { cookie: admin, method: 'DELETE' });
    const page = await call('/shipping', { cookie: admin });
    assert.match(page.body, /International · all other countries/);

    // Runs once: a deleted or edited provisional zone is never recreated or overwritten.
    const { ensureProvisionalInternational } = await import('../../src/server/shipping');
    assert.equal((await ensureProvisionalInternational()).applied, false);
  });

  test('international: country selection, quotation by default, customs info, verified zone rates and express only when set', async () => {
    // Without the provisional zone, countries with no zone get a staff quotation.
    const provisional = await prisma.shippingZone.findUniqueOrThrow({ where: { name: 'International (provisional)' } });
    await prisma.shippingZone.update({ where: { id: provisional.id }, data: { isActive: false } });
    try {
    const intl = { fullName: 'Ama Mensah', phone: '+233201234567', line1: '5 Ring Road', city: 'Accra', state: 'Greater Accra', postalCode: '00233', country: 'GH' };
    const q = await sf('/api/shipping/quote', { country: 'GH', state: '', items: [{ productId: light.id, quantity: 1 }] });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.deepEqual([q.body.data.status, q.body.data.reason, q.body.data.international, q.body.data.countryName], ['TO_BE_CONFIRMED', 'INTERNATIONAL', true, 'Ghana']);
    assert.equal(q.body.data.fee ?? null, null, 'no international rate is invented');
    assert.equal((await sf('/api/shipping/quote', { country: 'ZZ', state: '', items: [{ productId: light.id, quantity: 1 }] })).status, 400);

    const courier = await call('/api/shipping/couriers', { cookie: admin, json: { name: `Intl Courier ${uid()}`, scope: 'INTERNATIONAL', trackingUrlTemplate: 'https://track.example.test/{tracking}' } });
    assert.equal(courier.status, 201, JSON.stringify(courier.body));
    assert.equal((await call('/api/shipping/couriers', { cookie: admin, json: { name: `Bad ${uid()}`, trackingUrlTemplate: 'http://x.test/{tracking}' } })).status, 400);
    const checkoutPage = await sf('/checkout');
    assert.equal(checkoutPage.status, 200);

    const e = email();
    const placed = await sf('/api/checkout', { ...buyer, email: e, idempotencyKey: randomUUID(), address: intl, preferredCourier: courier.body.data.name, items: [{ productId: light.id, quantity: 1 }] });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const o = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber } });
    assert.deepEqual([o.shippingCountry, o.shippingMethod, Number(o.shippingAmount), o.preferredCourier], ['GH', 'QUOTE_REQUESTED', 0, courier.body.data.name]);
    assert.equal((o.shippingAddress as { country: string }).country, 'Ghana');
    const adminPage = await call(`/orders/${o.id}`, { cookie: admin });
    assert.match(adminPage.body, /data-testid="customs-info"/);
    assert.match(adminPage.body, /data-testid="shipping-quote-form"/);

    // Restricting destinations: Ghana not allowed any more → refused server-side.
    assert.equal((await call('/api/shipping/settings', { cookie: admin, method: 'PUT', json: { bands: [{ upToKg: 2, multiplier: 1 }], international: { enabled: true, countries: ['NG'] } } })).status, 400);
    const original = (await call('/api/shipping/settings', { cookie: admin })).body.data;
    try {
      assert.equal((await call('/api/shipping/settings', { cookie: admin, method: 'PUT', json: { bands: original.bands, international: { enabled: true, countries: ['GB'] } } })).status, 200);
      assert.equal((await sf('/api/shipping/quote', { country: 'GH', state: '', items: [{ productId: light.id, quantity: 1 }] })).status, 400);
      assert.equal((await sf('/api/checkout', { ...buyer, email: email(), idempotencyKey: randomUUID(), address: intl, items: [{ productId: light.id, quantity: 1 }] })).status, 400);
      assert.equal((await sf('/api/shipping/quote', { country: 'GB', state: 'London', items: [{ productId: light.id, quantity: 1 }] })).status, 200);
    } finally {
      await call('/api/shipping/settings', { cookie: admin, method: 'PUT', json: original });
    }

    // A verified international zone rate (entered by staff) is charged; express only when switched on with a fee.
    const zone = await call('/api/shipping/zones', { cookie: admin, json: { name: `West Africa ${uid()}`, kind: 'INTERNATIONAL', countries: ['GH'], rateMode: 'WEIGHT_BANDS', baseFee: '30000', estimate: '7–14 business days (test)', expressEnabled: true } });
    assert.equal(zone.status, 400, 'express needs a fee');
    const z2 = await call('/api/shipping/zones', { cookie: admin, json: { name: `West Africa ${uid()}`, kind: 'INTERNATIONAL', countries: ['GH'], rateMode: 'WEIGHT_BANDS', baseFee: '30000', estimate: '7–14 business days (test)', expressEnabled: true, expressBaseFee: '50000', expressEstimate: '3–5 business days (test)' } });
    assert.equal(z2.status, 201, JSON.stringify(z2.body));
    zoneIds.push(z2.body.data.id);
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name: `Clash ${uid()}`, kind: 'INTERNATIONAL', countries: ['GH'], baseFee: '1' } })).status, 409);
    const rated = await sf('/api/shipping/quote', { country: 'GH', state: '', items: [{ productId: light.id, quantity: 1 }] });
    assert.deepEqual([rated.body.data.status, rated.body.data.fee, rated.body.data.express.available, rated.body.data.express.fee], ['QUOTED', 30000, true, 50000]);
    const exp = await sf('/api/checkout', { ...buyer, email: email(), idempotencyKey: randomUUID(), address: intl, deliveryOption: 'EXPRESS', items: [{ productId: light.id, quantity: 1 }] });
    assert.equal(exp.status, 201, JSON.stringify(exp.body));
    const oe = await prisma.order.findUniqueOrThrow({ where: { orderNumber: exp.body.data.orderNumber } });
    assert.deepEqual([oe.deliveryOption, Number(oe.shippingAmount), oe.shippingEstimate], ['EXPRESS', 50000, '3–5 business days (test)']);
    // Express is not offered on the approved Nigerian zones.
    const ngExp = await sf('/api/shipping/quote', { country: 'NG', state: 'Lagos', option: 'EXPRESS', items: [{ productId: light.id, quantity: 1 }] });
    assert.equal(ngExp.body.data.express.available, false);
    await call(`/api/shipping/zones/${z2.body.data.id}`, { cookie: admin, method: 'DELETE' });
    } finally {
      await prisma.shippingZone.update({ where: { id: provisional.id }, data: { isActive: true } });
    }
  });

  test('suppliers, dispatch locations and multi-parcel shipments: allocation, payment gate, tracking, status sync', async () => {
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/suppliers', { cookie: pm })).status, 403);
    const s1 = await call('/api/suppliers', { cookie: admin, json: { name: `Supplier A ${uid()}`, email: 'a@supplier.test' } });
    const s2 = await call('/api/suppliers', { cookie: admin, json: { name: `Supplier B ${uid()}` } });
    assert.equal(s1.status, 201, JSON.stringify(s1.body));
    assert.equal((await call('/api/suppliers', { cookie: admin, json: { name: s1.body.data.name } })).status, 409, 'unique supplier name');
    const loc = await call('/api/dispatch-locations', { cookie: admin, json: { name: `Lagos Hub ${uid()}`, supplierId: s1.body.data.id, city: 'Ikeja', state: 'Lagos' } });
    assert.equal(loc.status, 201, JSON.stringify(loc.body));
    const courier = await call('/api/shipping/couriers', { cookie: admin, json: { name: `Local Courier ${uid()}`, scope: 'DOMESTIC', trackingUrlTemplate: 'https://courier.example.test/t/{tracking}' } });

    const mk = async (name: string, supplierId: string, dispatchLocationId?: string) => {
      const r = await call('/api/products', { cookie: admin, json: { name, priceAmount: '8000', status: 'ACTIVE', stockQuantity: 20, weightKg: '1', supplierId, dispatchLocationId } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.data;
    };
    const pa = await mk(`From A ${uid()}`, s1.body.data.id, loc.body.data.id);
    const pb = await mk(`From B ${uid()}`, s2.body.data.id);
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: pa.id } })).supplierName, s1.body.data.name);

    const e = email();
    const placed = await sf('/api/checkout', { ...buyer, email: e, idempotencyKey: randomUUID(), address: ng('Lagos', 'Ikeja'), items: [{ productId: pa.id, quantity: 2 }, { productId: pb.id, quantity: 1 }] });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.data.orderNumber }, include: { items: true } });
    assert.equal(Number(order.shippingAmount), 6000, '3 kg in Lagos → ₦4,000 × 1.5, charged once for the whole order');
    const itemA = order.items.find((i) => i.productId === pa.id)!;
    const itemB = order.items.find((i) => i.productId === pb.id)!;

    const p1 = await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: itemA.id, quantity: 2 }], courierId: courier.body.data.id, trackingNumber: 'AB 123' } });
    assert.equal(p1.status, 201, JSON.stringify(p1.body));
    const sh1 = await prisma.shipment.findUniqueOrThrow({ where: { id: p1.body.data.id } });
    assert.deepEqual([sh1.sequence, sh1.supplierId, sh1.dispatchLocationId, sh1.trackingUrl], [1, s1.body.data.id, loc.body.data.id, 'https://courier.example.test/t/AB%20123']);
    assert.equal((await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: itemA.id, quantity: 1 }] } })).status, 409, 'cannot ship more than ordered');
    const p2 = await call(`/api/orders/${order.id}/shipments`, { cookie: admin, json: { items: [{ orderItemId: itemB.id, quantity: 1 }], carrierName: 'Supplier own van', trackingNumber: 'B-77' } });
    assert.equal(p2.status, 201);
    assert.equal(p2.body.data.sequence, 2);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).shippingAmount.toString(), order.shippingAmount.toString(), 'parcels never add delivery charges');

    const ship = (id: string, status: string) => call(`/api/orders/${order.id}/shipments/${id}`, { cookie: admin, method: 'PATCH', json: { status } });
    assert.equal((await ship(sh1.id, 'SHIPPED')).status, 409, 'not dispatched before payment is confirmed');
    assert.equal((await ship(sh1.id, 'DELIVERED')).status, 409, 'PENDING → DELIVERED is not a valid step');
    assert.equal((await ship(sh1.id, 'PACKED')).status, 200);
    // Payments are disabled, so simulate a confirmed payment directly in the database.
    await prisma.order.update({ where: { id: order.id }, data: { status: 'PAID', paymentStatus: 'SUCCESSFUL' } });
    assert.equal((await ship(sh1.id, 'SHIPPED')).status, 200);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'PAID', 'not all parcels shipped yet');
    assert.equal((await ship(p2.body.data.id, 'SHIPPED')).status, 200);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'SHIPPED');
    await ship(sh1.id, 'DELIVERED');
    await ship(p2.body.data.id, 'DELIVERED');
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'DELIVERED');
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'shipment.create', entityId: order.id } }));

    const tracked = await sf('/api/track', { orderNumber: order.orderNumber, email: e });
    assert.equal(tracked.status, 200);
    const parcels = tracked.body.data.shipments;
    assert.equal(parcels.length, 2);
    assert.equal(parcels[0].trackingNumber, 'AB 123');
    assert.equal(parcels[0].trackingUrl, 'https://courier.example.test/t/AB%20123');
    assert.doesNotMatch(JSON.stringify(tracked.body), /Supplier A|supplier\.test/, 'supplier details stay internal');
    const page = await call(`/orders/${order.id}`, { cookie: admin });
    assert.match(page.body, /data-testid="shipment"/);

    // Suppliers in use are deactivated rather than deleted.
    assert.equal((await call(`/api/suppliers/${s1.body.data.id}`, { cookie: admin, method: 'DELETE' })).status, 200);
    assert.equal((await prisma.supplier.findUniqueOrThrow({ where: { id: s1.body.data.id } })).isActive, false);
    assert.equal((await call('/suppliers', { cookie: admin })).status, 200);
  });

  test('zone template no longer creates names that already exist; template zones stay inactive and unused', async () => {
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/shipping/zones/template', { cookie: pm, json: {} })).status, 403);
    const r = await call('/api/shipping/zones/template', { cookie: admin, json: {} });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(!r.body.data.created.includes('North Central'), 'approved zone of that name exists');
    const zones = await prisma.shippingZone.findMany({ where: { name: { in: r.body.data.created } } });
    zoneIds.push(...zones.map((z) => z.id));
    assert.ok(zones.every((z) => !z.isActive && z.baseFee === null));
    assert.deepEqual((await call('/api/shipping/zones/template', { cookie: admin, json: {} })).body.data.created, [], 'idempotent');
    assert.equal((await sf('/api/shipping/quote', { country: 'NG', state: 'Oyo', items: [{ productId: light.id, quantity: 1 }] })).body.data.zoneName, 'Southwest');
  });

  test('zone management: validation, permissions, one active zone per state, audit', async () => {
    const name = `Test Zone ${uid()}`;
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name, states: ['Atlantis'] } })).status, 400, 'only Nigerian states');
    assert.equal((await call('/api/shipping/zones', { cookie: admin, json: { name, states: [] } })).status, 400);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/shipping/zones', { cookie: pm })).status, 403);
    const clash = await call('/api/shipping/zones', { cookie: admin, json: { name, states: ['Ekiti', 'Bayelsa'], baseFee: '1' } });
    assert.equal(clash.status, 409, 'approved zones already cover every state');
    assert.match(clash.body.error, /Ekiti/);
    const { cookie: om } = await loginAs('ORDER_MANAGER');
    const inactive = await call('/api/shipping/zones', { cookie: om, json: { name, states: ['Ekiti'], isActive: false, baseFee: '1' } });
    assert.equal(inactive.status, 201, JSON.stringify(inactive.body));
    zoneIds.push(inactive.body.data.id);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'shipping.zoneCreate', entityId: inactive.body.data.id } }));
    assert.equal((await call(`/api/shipping/zones/${inactive.body.data.id}`, { cookie: admin, method: 'PATCH', json: { name, states: ['Ekiti'], isActive: true, baseFee: '1' } })).status, 409);
    assert.match((await call('/shipping', { cookie: admin })).body, new RegExp(name));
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
