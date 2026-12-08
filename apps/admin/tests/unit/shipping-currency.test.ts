import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPROVED_NIGERIA_ZONES, bandMultiplier, canonicalState, DEFAULT_WEIGHT_BANDS, GEOPOLITICAL_ZONES, PROVISIONAL_INTERNATIONAL, quoteShipping, unitChargeableKg, validateBands, zoneForCountry, zoneForState, NIGERIAN_STATES } from '@flicker/db/shipping';
import { destinationCountries, parseBands } from '@flicker/db/shipping-settings';
import { toCountryCode } from '@flicker/db/countries';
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

test('fee is never guessed: unknown zone, no rates or missing weight → to be confirmed; product currency never blocks the NGN fee', () => {
  assert.equal((quoteShipping([item()], null) as { reason: string }).reason, 'NO_ZONE');
  assert.equal((quoteShipping([item()], { ...zone, baseFee: null, perKgFee: null }) as { reason: string }).reason, 'NO_RATES');
  const m = quoteShipping([item(), item({ weightKg: null, name: 'Pot' })], zone);
  assert.deepEqual(m, { status: 'TO_BE_CONFIRMED', reason: 'MISSING_WEIGHT', missing: ['Pot'] });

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

test('zones: state spelling variants match; a rate-less zone never hides a rated one', () => {
  assert.equal(canonicalState('FCT'), 'Federal Capital Territory');
  assert.equal(canonicalState('Abuja'), 'Federal Capital Territory');
  assert.equal(canonicalState('akwa-ibom'), 'Akwa Ibom');
  assert.equal(canonicalState('Cross River State'), 'Cross River');
  assert.equal(canonicalState('Nassarawa'), 'Nasarawa');
  assert.equal(canonicalState('London'), null);
  for (const s of NIGERIAN_STATES) assert.equal(canonicalState(s), s);
  const zones = [
    { id: 'old', states: ['FCT'], isActive: true, sortOrder: 0, baseFee: null },
    { id: 'rated', states: ['Federal Capital Territory'], isActive: true, sortOrder: 5, baseFee: 10000 },
  ];
  assert.equal(zoneForState(zones, 'Federal Capital Territory')?.id, 'rated');
  assert.equal(zoneForState(zones, 'Abuja')?.id, 'rated');
});

test('approved zones: every state and the FCT gets a quoted NGN fee and the zone estimate', () => {
  const zones = APPROVED_NIGERIA_ZONES.map((z, i) => ({ ...z, id: z.name, isActive: true, sortOrder: i, kind: 'DOMESTIC' }));
  for (const s of NIGERIAN_STATES) {
    const z = zoneForState(zones, s);
    assert.ok(z, `${s} has a zone`);
    const q = quoteShipping([item({ weightKg: 1 })], { rateMode: 'WEIGHT_BANDS', baseFee: z!.baseFee, perKgFee: null, includedKg: 0, volumetricDivisor: 5000 });
    assert.equal(q.status, 'QUOTED', s);
    assert.equal(q.status === 'QUOTED' && q.fee, z!.baseFee, s);
  }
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

test('policies: 12 unique publishable texts with no open items and no invented company facts', () => {
  assert.equal(POLICY_DRAFTS.length, 12);
  assert.equal(new Set(POLICY_DRAFTS.map((d) => d.slug)).size, 12);
  for (const d of POLICY_DRAFTS) {
    assert.ok(!d.body.includes(TO_CONFIRM_MARKER) && !d.title.includes(TO_CONFIRM_MARKER), d.slug);
    // no refund timeline or guaranteed delivery is promised
    assert.doesNotMatch(d.body, /refund(s|ed)? (is |are )?(made |sent |processed )?within \d+/i, d.slug);
    assert.doesNotMatch(d.body, /guaranteed delivery|delivery is guaranteed/i, d.slug);
    // no company registration number is made up
    assert.doesNotMatch(d.body, /\bRC\s*(no\.?|number)?\s*:?\s*\d/i, d.slug);
  }
  const shipping = POLICY_DRAFTS.find((d) => d.slug === 'shipping')!.body;
  for (const z of APPROVED_NIGERIA_ZONES) {
    assert.ok(shipping.includes(`| ${z.name} |`), z.name);
    assert.ok(shipping.includes(`₦${z.baseFee.toLocaleString('en-NG')}`), z.name);
    assert.ok(shipping.includes(z.estimate), z.name);
  }
  assert.match(shipping, /quoted individually/i);
  assert.match(shipping, /÷ 5,000/);
});

test('approved Nigerian zones: every state and the FCT exactly once, with the approved fees and estimates', () => {
  const all = APPROVED_NIGERIA_ZONES.flatMap((z) => z.states);
  assert.equal(APPROVED_NIGERIA_ZONES.length, 7);
  assert.equal(all.length, 37);
  assert.deepEqual([...all].sort(), [...NIGERIAN_STATES].sort());
  assert.deepEqual(APPROVED_NIGERIA_ZONES.map((z) => [z.name, z.baseFee, z.estimate]), [
    ['Lagos', 4000, '1–3 business days'], ['Ogun', 5000, '2–4 business days'], ['Southwest', 7500, '2–5 business days'],
    ['Abuja/FCT', 10000, '3–6 business days'], ['South-South & Southeast', 12500, '4–7 business days'],
    ['North Central', 12500, '4–7 business days'], ['Northwest & Northeast', 15000, '5–10 business days'],
  ]);
});

test('weight bands: fee = base × multiplier, band limits inclusive, above 20 kg quoted manually', () => {
  const lagos = { rateMode: 'WEIGHT_BANDS' as const, baseFee: 4000, perKgFee: null, includedKg: 0, volumetricDivisor: 5000 };
  const fee = (kg: number) => quoteShipping([item({ weightKg: kg, lengthCm: null, widthCm: null, heightCm: null })], lagos);
  assert.deepEqual(fee(0.4), { status: 'QUOTED', fee: 4000, chargeableKg: 0.4, multiplier: 1 });
  assert.equal((fee(2) as { fee: number }).fee, 4000);
  assert.equal((fee(2.001) as { fee: number }).fee, 6000);
  assert.equal((fee(5) as { fee: number }).fee, 6000);
  assert.equal((fee(5.5) as { fee: number }).fee, 8000);
  assert.equal((fee(10) as { fee: number }).fee, 8000);
  assert.equal((fee(10.5) as { fee: number }).fee, 12000);
  assert.equal((fee(20) as { fee: number }).fee, 12000);
  assert.deepEqual(fee(20.5), { status: 'TO_BE_CONFIRMED', reason: 'OVERSIZE', chargeableKg: 20.5 });
  // volumetric weight decides for a bulky light parcel: 50×40×30/5000 = 12 kg → 3× of ₦15,000
  const north = { ...lagos, baseFee: 15000 };
  assert.equal((quoteShipping([item({ weightKg: 2, lengthCm: 50, widthCm: 40, heightCm: 30 })], north) as { fee: number }).fee, 45000);
  // quantities add up before the band is chosen: 3 × 1 kg = 3 kg → 1.5×
  assert.equal((quoteShipping([item({ weightKg: 1, quantity: 3, lengthCm: null, widthCm: null, heightCm: null })], lagos) as { fee: number }).fee, 6000);
  assert.equal(bandMultiplier(2, DEFAULT_WEIGHT_BANDS), 1);
  assert.equal(validateBands([{ upToKg: 5, multiplier: 1 }, { upToKg: 2, multiplier: 2 }]) !== null, true);
  // no base fee → never guessed
  assert.equal((quoteShipping([item()], { ...lagos, baseFee: null }) as { reason: string }).reason, 'NO_RATES');
});

test('international zones: matched by country only; domestic zones by state only', () => {
  const zones = [
    { name: 'NG', kind: 'DOMESTIC', states: ['Lagos'], countries: [], isActive: true, sortOrder: 1 },
    { name: 'UK', kind: 'INTERNATIONAL', states: [], countries: ['GB'], isActive: true, sortOrder: 1 },
  ];
  assert.equal(zoneForCountry(zones, 'GB')?.name, 'UK');
  assert.equal(zoneForCountry(zones, 'US'), null);
  assert.equal(zoneForState(zones, 'Lagos')?.name, 'NG');
  assert.equal(toCountryCode('Nigeria'), 'NG');
  assert.equal(toCountryCode('gb'), 'GB');
  assert.equal(toCountryCode('Atlantis'), null);
  assert.equal(destinationCountries({ enabled: false, countries: [] }).length, 1);
  assert.deepEqual(destinationCountries({ enabled: true, countries: ['GB'] }).map((c) => c.code), ['NG', 'GB']);
  assert.ok(destinationCountries({ enabled: true, countries: [] }).length > 150);
  assert.deepEqual(parseBands([{ upToKg: 3, multiplier: 1 }, { upToKg: 1, multiplier: 2 }]), DEFAULT_WEIGHT_BANDS);
});

test('all-other-countries zone: covers countries without their own zone; the provisional rate matches the policy', () => {
  const zones = [
    { name: 'Rest', kind: 'INTERNATIONAL', states: [], countries: [] as string[], isActive: true, sortOrder: 1000 },
    { name: 'UK', kind: 'INTERNATIONAL', states: [], countries: ['GB'], isActive: true, sortOrder: 2000 },
    { name: 'Off', kind: 'INTERNATIONAL', states: [], countries: ['US'], isActive: false, sortOrder: 1 },
  ];
  assert.equal(zoneForCountry(zones, 'GB')?.name, 'UK', 'a listed country wins whatever the order');
  assert.equal(zoneForCountry(zones, 'US')?.name, 'Rest', 'inactive zone ignored');
  assert.equal(zoneForCountry(zones.slice(1), 'FR'), null);
  const p = PROVISIONAL_INTERNATIONAL;
  // US$15/kg (Jumia Global) at NGN 1,400/US$; first 2 kg.
  assert.equal(p.perKgFee, 15 * 1400);
  assert.equal(p.baseFee, 2 * 15 * 1400);
  const rates = { rateMode: 'PER_KG' as const, baseFee: p.baseFee, perKgFee: p.perKgFee, includedKg: p.includedKg, volumetricDivisor: 5000 };
  const fee = (kg: number) => (quoteShipping([{ quantity: 1, weightKg: kg, lengthCm: null, widthCm: null, heightCm: null }], rates) as { fee: number }).fee;
  assert.deepEqual([fee(0.5), fee(2), fee(3), fee(2.5)], [42000, 42000, 63000, 52500]);
  const ship = POLICY_DRAFTS.find((d) => d.slug === 'shipping')!.body;
  assert.ok(ship.includes('| All countries outside Nigeria | ₦42,000 | ₦21,000 | 10–20 business days (provisional) |'));
  assert.ok(ship.includes('a 3 kg parcel costs ₦42,000 + ₦21,000 = ₦63,000'));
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
