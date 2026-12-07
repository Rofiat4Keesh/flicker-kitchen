import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GEOPOLITICAL_ZONES, quoteShipping, unitChargeableKg, zoneForState, NIGERIAN_STATES } from '@flicker/db/shipping';
import { convertAmount, parseCurrencySetting, formatCurrency } from '@flicker/db/currency';
import { parseProviderResponse } from '@flicker/db/rates';
import { POLICY_DRAFTS, TO_CONFIRM_MARKER } from '../../src/server/policy-drafts';
import { can } from '../../src/lib/auth/permissions';

const zone = { baseFee: 2000, perKgFee: 500, includedKg: 2, volumetricDivisor: 5000 };
const item = (o: Partial<{ quantity: number; weightKg: number | null; lengthCm: number | null; widthCm: number | null; heightCm: number | null; name: string }> = {}) =>
  ({ quantity: 1, weightKg: 1, lengthCm: null, widthCm: null, heightCm: null, ...o });

test('chargeable weight is the greater of actual and volumetric weight', () => {
  assert.equal(unitChargeableKg(item({ weightKg: 1.2 }), 5000), 1.2);
  assert.equal(unitChargeableKg(item({ weightKg: 1, lengthCm: 50, widthCm: 40, heightCm: 30 }), 5000), 12); // 60000/5000
  assert.equal(unitChargeableKg(item({ weightKg: 15, lengthCm: 50, widthCm: 40, heightCm: 30 }), 5000), 15);
  assert.equal(unitChargeableKg(item({ weightKg: null }), 5000), null);
});

test('hybrid fee = base + per kg above included weight, rounded up', () => {
  assert.deepEqual(quoteShipping([item({ weightKg: 1.5 })], zone), { status: 'QUOTED', fee: 2000, chargeableKg: 1.5 });
  assert.deepEqual(quoteShipping([item({ weightKg: 1.5, quantity: 3 })], zone), { status: 'QUOTED', fee: 3250, chargeableKg: 4.5 });
  assert.deepEqual(quoteShipping([item({ weightKg: 2.001 })], { ...zone, includedKg: 2 }), { status: 'QUOTED', fee: 2001, chargeableKg: 2.001 });
});

test('fee is never guessed: unknown zone, no rates, missing weight or non-NGN → to be confirmed', () => {
  assert.equal((quoteShipping([item()], null) as { reason: string }).reason, 'NO_ZONE');
  assert.equal((quoteShipping([item()], { ...zone, baseFee: null, perKgFee: null }) as { reason: string }).reason, 'NO_RATES');
  const m = quoteShipping([item(), item({ weightKg: null, name: 'Pot' })], zone);
  assert.deepEqual(m, { status: 'TO_BE_CONFIRMED', reason: 'MISSING_WEIGHT', missing: ['Pot'] });
  assert.equal((quoteShipping([item()], zone, { currency: 'USD' }) as { reason: string }).reason, 'CURRENCY');
});

test('zones: active zone with lowest sort order wins; only Nigerian states', () => {
  const zones = [
    { id: 'b', states: ['Lagos'], isActive: true, sortOrder: 2 },
    { id: 'a', states: ['Lagos'], isActive: false, sortOrder: 1 },
    { id: 'c', states: ['Kano'], isActive: true, sortOrder: 0 },
  ];
  assert.equal(zoneForState(zones, 'Lagos')?.id, 'b');
  assert.equal(zoneForState(zones, 'Oyo'), null);
  assert.equal(NIGERIAN_STATES.length, 37);
});

test('currency conversion uses naira per unit and never invents a rate', () => {
  const r = { USD: 1500, GBP: 2000, EUR: 1600 };
  assert.equal(convertAmount(30000, 'NGN', 'USD', r), 20);
  assert.equal(convertAmount(20, 'USD', 'NGN', r), 30000);
  assert.equal(convertAmount(20, 'GBP', 'EUR', r), 25);
  assert.equal(convertAmount(100, 'NGN', 'GBP', {}), null);
  assert.match(formatCurrency(12.5, 'GBP'), /£12\.50/);
  assert.match(formatCurrency(12.5, 'EUR'), /12[.,]50/);
});

test('currency settings: legacy usdDisplayEnabled maps to USD; manual rates take priority by default', () => {
  const legacy = parseCurrencySetting({ usdDisplayEnabled: true });
  assert.deepEqual(legacy.enabled, ['USD']);
  assert.deepEqual(legacy.useManual, { USD: true, GBP: true, EUR: true });
  assert.equal(legacy.autoEnabled, false);
  const s = parseCurrencySetting({ enabled: ['GBP', 'XXX', 'GBP'], useManual: { EUR: false }, autoEnabled: true });
  assert.deepEqual(s.enabled, ['GBP']);
  assert.equal(s.useManual.EUR, false);
});

test('provider response parsing: NGN base only, inverted to naira per unit', () => {
  const p = parseProviderResponse({ result: 'success', base_code: 'NGN', time_last_update_unix: 1_700_000_000, rates: { USD: 0.0005, GBP: 0.0004, EUR: 0.000625, JPY: 0.1 } });
  assert.deepEqual(p.ngnPer, { USD: 2000, GBP: 2500, EUR: 1600 });
  assert.equal(p.observedAt.getTime(), 1_700_000_000_000);
  assert.throws(() => parseProviderResponse({ result: 'success', base_code: 'USD', rates: { NGN: 1500 } }));
  assert.throws(() => parseProviderResponse({ result: 'error', 'error-type': 'quota-reached' }), /quota-reached/);
  assert.throws(() => parseProviderResponse({ base_code: 'NGN', rates: { USD: 0 } }));
});

test('policies: 12 unique drafts, each with undecided rules marked for approval', () => {
  assert.equal(POLICY_DRAFTS.length, 12);
  assert.equal(new Set(POLICY_DRAFTS.map((d) => d.slug)).size, 12);
  for (const d of POLICY_DRAFTS) assert.ok(d.body.includes(TO_CONFIRM_MARKER), d.slug);
  // never promise a delivery time or refund timeline in the drafts
  for (const d of POLICY_DRAFTS) assert.doesNotMatch(d.body, /within \d+ (working )?days/i, d.slug);
});

test('shipping:manage permission', () => {
  assert.equal(can('ORDER_MANAGER', 'shipping:manage'), true);
  assert.equal(can('ADMIN', 'shipping:manage'), true);
  assert.equal(can('PRODUCT_MANAGER', 'shipping:manage'), false);
  assert.equal(can('SUPPORT_STAFF', 'shipping:manage'), false);
});

test('geopolitical zone template covers every state exactly once and has no fees', () => {
  const all = GEOPOLITICAL_ZONES.flatMap((z) => z.states);
  assert.equal(GEOPOLITICAL_ZONES.length, 6);
  assert.equal(all.length, 37);
  assert.deepEqual([...all].sort(), [...NIGERIAN_STATES].sort());
  for (const z of GEOPOLITICAL_ZONES) assert.deepEqual(Object.keys(z).sort(), ['name', 'states']);
});

test('legal review pack in docs/legal-review matches the policy drafts', async () => {
  const { execFileSync } = await import('node:child_process');
  const path = await import('node:path');
  const out = execFileSync(process.execPath, ['--import', 'tsx', path.resolve(__dirname, '../../scripts/export-policies.ts'), '--check'], { encoding: 'utf8' });
  assert.match(out, /up to date/);
});
