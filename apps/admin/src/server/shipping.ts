import { prisma, Prisma } from '@flicker/db';
import { GEOPOLITICAL_ZONES, NIGERIAN_STATES, quoteShipping } from '@flicker/db/shipping';
import type { ShippingZoneInput } from '../lib/validation';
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

/** A state may belong to only one active zone, so every address has a single, predictable rate. */
async function assertNoOverlap(input: ShippingZoneInput, exceptId?: string) {
  if (!input.isActive) return;
  const others = await prisma.shippingZone.findMany({ where: { isActive: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { name: true, states: true } });
  const clashes = others.flatMap((o) => input.states.filter((s) => o.states.includes(s)).map((s) => `${s} (already in "${o.name}")`));
  if (clashes.length) throw new ServiceError(409, `Each state can be in only one active zone: ${clashes.join(', ')}.`, { states: ['Remove the states already covered by another active zone.'] });
}

function toData(input: ShippingZoneInput, actor: AuditActor) {
  return {
    name: input.name, description: input.description ?? null, states: input.states, estimate: input.estimate ?? null,
    baseFee: dec(input.baseFee), perKgFee: dec(input.perKgFee), includedKg: new Prisma.Decimal(input.includedKg),
    volumetricDivisor: input.volumetricDivisor, isActive: input.isActive, sortOrder: input.sortOrder, updatedByName: actor.name,
  };
}

function describe(input: ShippingZoneInput) {
  const fees = input.baseFee == null && input.perKgFee == null ? 'no fees (delivery to be confirmed)' : `base ₦${input.baseFee ?? 0} + ₦${input.perKgFee ?? 0}/kg above ${input.includedKg} kg, divisor ${input.volumetricDivisor}`;
  return `${input.states.length} state(s); ${fees}; estimate ${input.estimate ? `"${input.estimate}"` : 'not set'}; ${input.isActive ? 'active' : 'inactive'}`;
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
  const zones = await prisma.shippingZone.findMany({ where: { isActive: true }, select: { states: true } });
  const covered = new Set(zones.flatMap((z) => z.states));
  return NIGERIAN_STATES.filter((s) => !covered.has(s));
}

/** Example fee for a parcel, so staff can check a zone's settings. */
export function exampleFee(zone: { baseFee: Prisma.Decimal | null; perKgFee: Prisma.Decimal | null; includedKg: Prisma.Decimal; volumetricDivisor: number }, kg: number) {
  const q = quoteShipping([{ quantity: 1, weightKg: kg, lengthCm: null, widthCm: null, heightCm: null }], { baseFee: num(zone.baseFee), perKgFee: num(zone.perKgFee), includedKg: num(zone.includedKg) ?? 0, volumetricDivisor: zone.volumetricDivisor });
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
