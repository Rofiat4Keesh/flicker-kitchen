/**
 * Suppliers (dropshipping partners) and dispatch locations (where parcels are sent from).
 * Records in use are switched off rather than deleted, so products and shipment history keep them.
 */
import { prisma, Prisma } from '@flicker/db';
import { countryName } from '@flicker/db/countries';
import type { DispatchLocationInput, SupplierInput } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { notFound, ServiceError } from './errors';

const unique = (what: string) => (e: unknown): never => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ServiceError(409, `A ${what} with this name already exists.`, { name: ['Use a different name.'] });
  throw e;
};

export function listSuppliers() {
  return prisma.supplier.findMany({
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { products: true, shipments: true } }, dispatchLocations: { orderBy: { name: 'asc' } } },
  });
}

export function listDispatchLocations() {
  return prisma.dispatchLocation.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { supplier: { select: { id: true, name: true } }, _count: { select: { products: true, shipments: true } } } });
}

export async function saveSupplier(id: string | null, input: SupplierInput, actor: AuditActor) {
  const data = { name: input.name, contactName: input.contactName ?? null, email: input.email ?? null, phone: input.phone ?? null, notes: input.notes ?? null, isActive: input.isActive };
  return prisma.$transaction(async (tx) => {
    if (id && !(await tx.supplier.findUnique({ where: { id } }))) throw notFound('Supplier');
    const s = id ? await tx.supplier.update({ where: { id }, data }).catch(unique('supplier')) : await tx.supplier.create({ data }).catch(unique('supplier'));
    // Keep the product's free-text supplier name in step for older screens and exports.
    if (id) await tx.product.updateMany({ where: { supplierId: id }, data: { supplierName: s.name } });
    await recordAudit(tx, actor, { action: id ? 'supplier.update' : 'supplier.create', entityType: 'Supplier', entityId: s.id, summary: `${id ? 'Updated' : 'Added'} supplier "${s.name}" (${s.isActive ? 'active' : 'inactive'}).` });
    return s;
  });
}

export async function deleteSupplier(id: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const s = await tx.supplier.findUnique({ where: { id }, include: { _count: { select: { products: true, shipments: true, dispatchLocations: true } } } });
    if (!s) throw notFound('Supplier');
    const used = s._count.products + s._count.shipments + s._count.dispatchLocations;
    if (used > 0) {
      await tx.supplier.update({ where: { id }, data: { isActive: false } });
      await recordAudit(tx, actor, { action: 'supplier.update', entityType: 'Supplier', entityId: id, summary: `Switched off supplier "${s.name}" (still linked to products, locations or shipments, so kept).` });
      return { deleted: false };
    }
    await tx.supplier.delete({ where: { id } });
    await recordAudit(tx, actor, { action: 'supplier.delete', entityType: 'Supplier', entityId: id, summary: `Deleted supplier "${s.name}".` });
    return { deleted: true };
  });
}

export async function saveDispatchLocation(id: string | null, input: DispatchLocationInput, actor: AuditActor) {
  if (input.supplierId && !(await prisma.supplier.findUnique({ where: { id: input.supplierId } }))) throw new ServiceError(400, 'Choose an existing supplier.', { supplierId: ['Unknown supplier.'] });
  const data = { name: input.name, supplierId: input.supplierId ?? null, address: input.address ?? null, city: input.city, state: input.state ?? null, country: input.country, isActive: input.isActive };
  return prisma.$transaction(async (tx) => {
    if (id && !(await tx.dispatchLocation.findUnique({ where: { id } }))) throw notFound('Dispatch location');
    const l = id ? await tx.dispatchLocation.update({ where: { id }, data }).catch(unique('dispatch location')) : await tx.dispatchLocation.create({ data }).catch(unique('dispatch location'));
    await recordAudit(tx, actor, { action: id ? 'dispatchLocation.update' : 'dispatchLocation.create', entityType: 'DispatchLocation', entityId: l.id, summary: `${id ? 'Updated' : 'Added'} dispatch location "${l.name}" (${[l.city, l.state, countryName(l.country)].filter(Boolean).join(', ')}).` });
    return l;
  });
}

export async function deleteDispatchLocation(id: string, actor: AuditActor) {
  return prisma.$transaction(async (tx) => {
    const l = await tx.dispatchLocation.findUnique({ where: { id }, include: { _count: { select: { products: true, shipments: true } } } });
    if (!l) throw notFound('Dispatch location');
    if (l._count.products + l._count.shipments > 0) {
      await tx.dispatchLocation.update({ where: { id }, data: { isActive: false } });
      await recordAudit(tx, actor, { action: 'dispatchLocation.update', entityType: 'DispatchLocation', entityId: id, summary: `Switched off dispatch location "${l.name}" (in use, so kept).` });
      return { deleted: false };
    }
    await tx.dispatchLocation.delete({ where: { id } });
    await recordAudit(tx, actor, { action: 'dispatchLocation.delete', entityType: 'DispatchLocation', entityId: id, summary: `Deleted dispatch location "${l.name}".` });
    return { deleted: true };
  });
}

/** Choices for the product form (product managers may pick but not edit suppliers). */
export async function productSupplierOptions() {
  const [suppliers, locations] = await Promise.all([
    prisma.supplier.findMany({ select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } }),
    prisma.dispatchLocation.findMany({ select: { id: true, name: true, supplierId: true, isActive: true }, orderBy: { name: 'asc' } }),
  ]);
  return { suppliers, locations };
}
