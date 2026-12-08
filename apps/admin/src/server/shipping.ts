import { prisma, Prisma } from '@flicker/db';
import { countryName } from '@flicker/db/countries';
import { APPROVED_NIGERIA_ZONES, DEFAULT_WEIGHT_BANDS, PROVISIONAL_INTERNATIONAL, GEOPOLITICAL_ZONES, NIGERIAN_STATES, quoteShipping, validateBands, zoneForState, type WeightBand } from '@flicker/db/shipping';
import { INTERNATIONAL_KEY, shippingSettings, WEIGHT_BANDS_KEY } from '@flicker/db/shipping-settings';
import type { CourierInput, ShippingSettingsInput, ShippingZoneInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';

const dec = (v: string | null | undefined) => (v == null ? null : new Prisma.Decimal(v));
const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d.toString()));

export function listZones() {
  return prisma.shippingZone.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
}

export async function getZone(id: string) {
  const z = await prisma.shippingZone.findUnique({ where: { id } });
  if (!z) throw notFound('Shipping zone');
  return z;
}

/** A state (or country) may belong to only one active zone, so every address has a single, predictable rate. */
async function assertNoOverlap(input: ShippingZoneInput, exceptId?: string) {
  if (!input.isActive) return;
  const others = await prisma.shippingZone.findMany({ where: { isActive: true, kind: input.kind, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { name: true, states: true, countries: true } });
  if (input.kind === 'DOMESTIC') {
    const clashes = others.flatMap((o) => input.states.filter((s) => o.states.includes(s)).map((s) => `${s} (already in "${o.name}")`));
    if (clashes.length) throw new ServiceError(409, `Each state can be in only one active zone: ${clashes.join(', ')}.`, { states: ['Remove the states already covered by another active zone.'] });
  } else if (input.allOtherCountries) {
    const other = others.find((o) => o.countries.length === 0);
    if (other) throw new ServiceError(409, `Only one active zone can cover all other countries ("${other.name}" already does).`, { countries: ['Choose countries, or switch the other zone off first.'] });
  } else {
    const clashes = others.flatMap((o) => input.countries.filter((c) => o.countries.includes(c)).map((c) => `${countryName(c)} (already in "${o.name}")`));
    if (clashes.length) throw new ServiceError(409, `Each country can be in only one active zone: ${clashes.join(', ')}.`, { countries: ['Remove the countries already covered by another active zone.'] });
  }
}

function toData(input: ShippingZoneInput, actor: AuditActor) {
  return {
    name: input.name, description: input.description ?? null, kind: input.kind, states: input.states, countries: input.countries, rateMode: input.rateMode,
    estimate: input.estimate ?? null, baseFee: dec(input.baseFee), perKgFee: dec(input.perKgFee), includedKg: new Prisma.Decimal(input.includedKg),
    expressEnabled: input.expressEnabled, expressBaseFee: dec(input.expressBaseFee), expressEstimate: input.expressEstimate ?? null,
    volumetricDivisor: input.volumetricDivisor, isActive: input.isActive, sortOrder: input.sortOrder, updatedByName: actor.name,
  };
}

function describe(input: ShippingZoneInput) {
  const fees = input.rateMode === 'WEIGHT_BANDS'
    ? input.baseFee == null ? 'no base fee (quotation)' : `base ₦${input.baseFee} × weight-band multiplier, divisor ${input.volumetricDivisor}`
    : input.baseFee == null && input.perKgFee == null ? 'no fees (delivery to be confirmed)' : `base ₦${input.baseFee ?? 0} + ₦${input.perKgFee ?? 0}/kg above ${input.includedKg} kg, divisor ${input.volumetricDivisor}`;
  const where = input.kind === 'DOMESTIC' ? `${input.states.length} state(s)` : input.allOtherCountries ? 'international, all other countries' : `international, ${input.countries.length} countr${input.countries.length === 1 ? 'y' : 'ies'}`;
  const express = input.expressEnabled ? `; express ₦${input.expressBaseFee}${input.expressEstimate ? ` "${input.expressEstimate}"` : ''}` : '; express off';
  return `${where}; ${fees}; estimate ${input.estimate ? `"${input.estimate}"` : 'not set'}${express}; ${input.isActive ? 'active' : 'inactive'}`;
}

function uniqueName(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ServiceError(409, 'A zone with this name already exists.', { name: ['Use a different name.'] });
  throw e;
}

export async function createZone(input: ShippingZoneInput, actor: AuditActor) {
  await assertNoOverlap(input);
  return prisma.$transaction(async (tx) => {
    const zone = await tx.shippingZone.create({ data: toData(input, actor) }).catch(uniqueName);
    await recordAudit(tx, actor, { action: 'shipping.zoneCreate', entityType: 'ShippingZone', entityId: zone.id, summary: `Created shipping zone "${input.name}": ${describe(input)}.` });
    return zone;
  });
}

export async function updateZone(id: string, input: ShippingZoneInput, actor: AuditActor) {
  await getZone(id);
  await assertNoOverlap(input, id);
  return prisma.$transaction(async (tx) => {
    const zone = await tx.shippingZone.update({ where: { id }, data: toData(input, actor) }).catch(uniqueName);
    await recordAudit(tx, actor, { action: 'shipping.zoneUpdate', entityType: 'ShippingZone', entityId: id, summary: `Updated shipping zone "${input.name}": ${describe(input)}.` });
    return zone;
  });
}

/** Zones are only referenced by name on past orders, so deleting one never changes an order. */
export async function deleteZone(id: string, actor: AuditActor) {
  const zone = await getZone(id);
  await prisma.$transaction(async (tx) => {
    await tx.shippingZone.delete({ where: { id } });
    await recordAudit(tx, actor, { action: 'shipping.zoneDelete', entityType: 'ShippingZone', entityId: id, summary: `Deleted shipping zone "${zone.name}".` });
  });
}

/** States with no active zone (orders there get "delivery fee to be confirmed"). */
export async function uncoveredStates() {
  return (await stateCoverage()).filter((r) => r.status !== 'OK').map((r) => r.state);
}

export type StateCoverage = { state: string; zone: string | null; fee: number | null; estimate: string | null; status: 'OK' | 'NO_ZONE' | 'NO_RATE' };

/**
 * Audit of all 36 states and the FCT exactly as checkout sees them: the zone that prices the state, its
 * NGN base fee (for parcels up to the first weight band) and its estimate.
 */
export async function stateCoverage(): Promise<StateCoverage[]> {
  const zones = await prisma.shippingZone.findMany({ where: { isActive: true, kind: 'DOMESTIC' }, select: { name: true, states: true, isActive: true, sortOrder: true, kind: true, baseFee: true, estimate: true } });
  return NIGERIAN_STATES.map((state) => {
    const z = zoneForState(zones, state);
    if (!z) return { state, zone: null, fee: null, estimate: null, status: 'NO_ZONE' as const };
    if (z.baseFee === null) return { state, zone: z.name, fee: null, estimate: z.estimate, status: 'NO_RATE' as const };
    return { state, zone: z.name, fee: Number(z.baseFee.toString()), estimate: z.estimate, status: 'OK' as const };
  });
}

/** Example fee for a parcel, so staff can check a zone's settings. */
export function exampleFee(zone: { rateMode: 'PER_KG' | 'WEIGHT_BANDS'; baseFee: Prisma.Decimal | null; perKgFee: Prisma.Decimal | null; includedKg: Prisma.Decimal; volumetricDivisor: number }, kg: number, bands: WeightBand[] = DEFAULT_WEIGHT_BANDS) {
  const q = quoteShipping([{ quantity: 1, weightKg: kg, lengthCm: null, widthCm: null, heightCm: null }], { rateMode: zone.rateMode, baseFee: num(zone.baseFee), perKgFee: num(zone.perKgFee), includedKg: num(zone.includedKg) ?? 0, volumetricDivisor: zone.volumetricDivisor }, { bands });
  return q.status === 'QUOTED' ? q.fee : null;
}

/** Active products with no weight: their orders cannot be priced automatically. */
export function productsMissingWeight(take = 20) {
  return prisma.product.findMany({ where: { status: 'ACTIVE', weightKg: null }, select: { id: true, name: true }, orderBy: { updatedAt: 'desc' }, take });
}

/**
 * Creates Nigeria's six geopolitical zones as INACTIVE zones with no fees and no estimate, skipping
 * any name that already exists. Staff then enter the agreed fees and estimate and switch each on.
 */
export async function createStandardZones(actor: AuditActor) {
  const existing = new Set((await prisma.shippingZone.findMany({ select: { name: true } })).map((z) => z.name.toLowerCase()));
  const created: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const [i, z] of GEOPOLITICAL_ZONES.entries()) {
      if (existing.has(z.name.toLowerCase())) continue;
      const zone = await tx.shippingZone.create({
        data: { name: z.name, states: z.states, isActive: false, sortOrder: (i + 1) * 10, description: 'Created from the geopolitical zone template. Enter the agreed fees and delivery estimate, then make it active.', updatedByName: actor.name },
      });
      await recordAudit(tx, actor, { action: 'shipping.zoneCreate', entityType: 'ShippingZone', entityId: zone.id, summary: `Created shipping zone "${z.name}" from the template: ${z.states.length} state(s); no fees; inactive.` });
      created.push(z.name);
    }
  });
  return { created };
}

// ---------------------------------------------------------------------------
// Approved Nigerian zones, weight bands and international settings
// ---------------------------------------------------------------------------

export const APPROVED_CONFIG_KEY = 'shipping.approvedConfig';
/** 2: re-checks coverage once on databases where version 1 left states without a rate. */
export const APPROVED_CONFIG_VERSION = 2;

/**
 * Applies management's approved Nigerian configuration: seven active zones with standard base fees ×
 * weight-band multipliers and approved estimates. Zones with these names are updated (never deleted);
 * any other active domestic zone is switched off (kept, with its settings) because every state is now
 * covered exactly once. Express stays off. Every change is audit-logged.
 */
export async function applyApprovedNigeriaZones(actor: AuditActor) {
  const result = { created: [] as string[], updated: [] as string[], deactivated: [] as string[] };
  await prisma.$transaction(async (tx) => {
    const approvedNames = new Set(APPROVED_NIGERIA_ZONES.map((z) => z.name.toLowerCase()));
    const others = await tx.shippingZone.findMany({ where: { kind: 'DOMESTIC', isActive: true } });
    for (const o of others.filter((o) => !approvedNames.has(o.name.toLowerCase()))) {
      await tx.shippingZone.update({ where: { id: o.id }, data: { isActive: false, updatedByName: actor.name } });
      await recordAudit(tx, actor, { action: 'shipping.zoneUpdate', entityType: 'ShippingZone', entityId: o.id, summary: `Switched off shipping zone "${o.name}" when applying the approved Nigerian zones (settings kept).` });
      result.deactivated.push(o.name);
    }
    for (const [i, z] of APPROVED_NIGERIA_ZONES.entries()) {
      const data = {
        kind: 'DOMESTIC' as const, states: z.states, countries: [], rateMode: 'WEIGHT_BANDS' as const, estimate: z.estimate,
        baseFee: new Prisma.Decimal(z.baseFee), perKgFee: null, includedKg: new Prisma.Decimal(0), volumetricDivisor: 5000,
        expressEnabled: false, isActive: true, sortOrder: (i + 1) * 10, updatedByName: actor.name,
      };
      const existing = await tx.shippingZone.findFirst({ where: { name: { equals: z.name, mode: 'insensitive' } } });
      const summary = `${z.states.length} state(s); base ₦${z.baseFee.toLocaleString('en-NG')} × weight-band multiplier; estimate "${z.estimate}"; express off; active.`;
      if (existing) {
        await tx.shippingZone.update({ where: { id: existing.id }, data });
        await recordAudit(tx, actor, { action: 'shipping.zoneUpdate', entityType: 'ShippingZone', entityId: existing.id, summary: `Applied the approved settings to "${existing.name}": ${summary}` });
        result.updated.push(existing.name);
      } else {
        const created = await tx.shippingZone.create({ data: { ...data, name: z.name, description: 'Approved Nigerian delivery zone (management decision, December 2026).' } });
        await recordAudit(tx, actor, { action: 'shipping.zoneCreate', entityType: 'ShippingZone', entityId: created.id, summary: `Created approved zone "${z.name}": ${summary}` });
        result.created.push(z.name);
      }
    }
    const marker = { version: APPROVED_CONFIG_VERSION, appliedAt: new Date().toISOString(), by: actor.name };
    await tx.storeSetting.upsert({ where: { key: APPROVED_CONFIG_KEY }, create: { key: APPROVED_CONFIG_KEY, value: marker, updatedByName: actor.name }, update: { value: marker, updatedByName: actor.name } });
  });
  return result;
}

/**
 * Runs at start-up, once per configuration version. If every state and the FCT is already priced by an
 * active zone, the configuration staff are using is kept untouched (only the marker is written). If any
 * state would show "no delivery rate", the approved Nigerian zones are applied so every state is priced
 * again (other zones are switched off, never deleted; everything is audit-logged).
 */
export async function ensureShippingDefaults() {
  const marker = await prisma.storeSetting.findUnique({ where: { key: APPROVED_CONFIG_KEY } });
  const version = Number((marker?.value as { version?: number } | null)?.version ?? 0);
  if (version >= APPROVED_CONFIG_VERSION) return { applied: false, reason: 'already applied' as const };
  const gaps = await uncoveredStates();
  const actor = { id: null, name: 'System (approved shipping configuration)' };
  if (gaps.length === 0) {
    const value = { version: APPROVED_CONFIG_VERSION, checkedAt: new Date().toISOString(), by: actor.name, note: 'All states priced; existing zones kept.' };
    await prisma.storeSetting.upsert({ where: { key: APPROVED_CONFIG_KEY }, create: { key: APPROVED_CONFIG_KEY, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    return { applied: false, reason: 'all states priced' as const };
  }
  const r = await applyApprovedNigeriaZones(actor);
  return { applied: true, repairedStates: gaps, ...r };
}

export const getShippingSettings = () => shippingSettings(prisma);

export async function saveShippingSettings(input: ShippingSettingsInput, actor: AuditActor) {
  const bands = [...input.bands].sort((a, b) => a.upToKg - b.upToKg);
  const err = validateBands(bands);
  if (err) throw new ServiceError(400, err, { bands: [err] });
  const international = { enabled: input.international.enabled, countries: [...new Set(input.international.countries)] };
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of [[WEIGHT_BANDS_KEY, bands], [INTERNATIONAL_KEY, international]] as const) {
      await tx.storeSetting.upsert({ where: { key }, create: { key, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    }
    await recordAudit(tx, actor, {
      action: 'shipping.settings', entityType: 'ShippingSettings', entityId: 'shipping',
      summary: `Weight bands: ${bands.map((b) => `≤${b.upToKg} kg ×${b.multiplier}`).join(', ')}, above ${bands[bands.length - 1].upToKg} kg quoted. International delivery ${international.enabled ? `on (${international.countries.length ? `${international.countries.length} countries` : 'all countries'}, quotation unless a zone has rates)` : 'off'}.`,
    });
  });
  return { bands, international };
}

// ---------------------------------------------------------------------------
// Couriers
// ---------------------------------------------------------------------------

export const listCouriers = () => prisma.courier.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] });

function courierName(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ServiceError(409, 'A courier with this name already exists.', { name: ['Use a different name.'] });
  throw e;
}

export async function saveCourier(id: string | null, input: CourierInput, actor: AuditActor) {
  const data = { name: input.name, scope: input.scope, trackingUrlTemplate: input.trackingUrlTemplate ?? null, notes: input.notes ?? null, isActive: input.isActive };
  return prisma.$transaction(async (tx) => {
    if (id && !(await tx.courier.findUnique({ where: { id } }))) throw notFound('Courier');
    const c = id ? await tx.courier.update({ where: { id }, data }).catch(courierName) : await tx.courier.create({ data }).catch(courierName);
    await recordAudit(tx, actor, { action: id ? 'courier.update' : 'courier.create', entityType: 'Courier', entityId: c.id, summary: `${id ? 'Updated' : 'Added'} courier "${c.name}" (${c.scope.toLowerCase()}, ${c.isActive ? 'active' : 'inactive'}).` });
    return c;
  });
}

/** Couriers used on shipments are switched off instead of deleted, so shipment history stays intact. */
export async function deleteCourier(id: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.courier.findUnique({ where: { id }, include: { _count: { select: { shipments: true } } } });
    if (!c) throw notFound('Courier');
    if (c._count.shipments > 0) {
      await tx.courier.update({ where: { id }, data: { isActive: false } });
      await recordAudit(tx, actor, { action: 'courier.update', entityType: 'Courier', entityId: id, summary: `Switched off courier "${c.name}" (used on ${c._count.shipments} shipment(s), so kept).` });
      return { deleted: false };
    }
    await tx.courier.delete({ where: { id } });
    await recordAudit(tx, actor, { action: 'courier.delete', entityType: 'Courier', entityId: id, summary: `Deleted courier "${c.name}".` });
    return { deleted: true };
  });
}

// ---------------------------------------------------------------------------
// Provisional international rate (management instruction, December 2026)
// ---------------------------------------------------------------------------

export const PROVISIONAL_INTL_KEY = 'shipping.provisionalInternational';

/**
 * Runs once per database at start-up. Creates the "International (provisional)" zone covering all
 * countries without their own zone (see PROVISIONAL_INTERNATIONAL for how the rate was derived),
 * unless staff already have an active all-other-countries zone or a zone with that name. Never
 * changes a zone staff created; once the marker is written, staff edits or deletion are kept.
 */
export async function ensureProvisionalInternational() {
  if (await prisma.storeSetting.findUnique({ where: { key: PROVISIONAL_INTL_KEY } })) return { applied: false as const, reason: 'already applied' };
  const actor: AuditActor = { id: null, name: 'System (management instruction)' };
  return prisma.$transaction(async (tx) => {
    const existing = await tx.shippingZone.findFirst({ where: { OR: [{ name: PROVISIONAL_INTERNATIONAL.name }, { kind: 'INTERNATIONAL', isActive: true, countries: { isEmpty: true } }] }, select: { name: true } });
    let zoneId: string | null = null;
    if (!existing) {
      const p = PROVISIONAL_INTERNATIONAL;
      const zone = await tx.shippingZone.create({ data: {
        name: p.name, description: p.description, kind: 'INTERNATIONAL', states: [], countries: [], rateMode: 'PER_KG',
        baseFee: new Prisma.Decimal(p.baseFee), perKgFee: new Prisma.Decimal(p.perKgFee), includedKg: new Prisma.Decimal(p.includedKg),
        volumetricDivisor: 5000, estimate: p.estimate, expressEnabled: false, isActive: true, sortOrder: 1000, updatedByName: actor.name,
      } });
      zoneId = zone.id;
      await recordAudit(tx, actor, { action: 'shipping.zoneCreate', entityType: 'ShippingZone', entityId: zone.id, summary: `Created "${p.name}" for all countries without their own zone: ₦${p.baseFee.toLocaleString('en-NG')} for the first ${p.includedKg} kg, then ₦${p.perKgFee.toLocaleString('en-NG')} per kg, "${p.estimate}". Provisional (references: Jumia Global, Temu; Jiji publishes none), not a verified courier rate.` });
    }
    const value = { version: 1, at: new Date().toISOString(), created: Boolean(zoneId), kept: existing?.name ?? null };
    await tx.storeSetting.create({ data: { key: PROVISIONAL_INTL_KEY, value, updatedByName: actor.name } });
    return zoneId ? { applied: true as const, zoneId } : { applied: false as const, reason: `kept "${existing!.name}"` };
  });
}
