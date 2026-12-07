import { NextResponse } from 'next/server';
import { requireCustomer } from '@/lib/customer-auth';
import { HttpError, readJson, route } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { addressInput } from '@/lib/validation';

type Ctx = { params: Promise<{ id: string }> };

/** Loads an address only if it belongs to the signed-in customer (otherwise 404, never another customer's data). */
async function own(id: string, customerId: string) {
  const a = await prisma.customerAddress.findFirst({ where: { id, customerId } });
  if (!a) throw new HttpError(404, 'Address not found.');
  return a;
}

export const PATCH = route<Ctx>(async (req, { params }) => {
  const c = await requireCustomer();
  const { id } = await params;
  await own(id, c.id);
  const input = addressInput.parse(await readJson(req));
  const updated = await prisma.$transaction(async (tx) => {
    if (input.isDefault) await tx.customerAddress.updateMany({ where: { customerId: c.id }, data: { isDefault: false } });
    return tx.customerAddress.update({ where: { id }, data: { ...input, isDefault: input.isDefault ?? undefined } });
  });
  return NextResponse.json({ data: updated });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const c = await requireCustomer();
  const { id } = await params;
  const a = await own(id, c.id);
  await prisma.$transaction(async (tx) => {
    await tx.customerAddress.delete({ where: { id } });
    if (a.isDefault) {
      const next = await tx.customerAddress.findFirst({ where: { customerId: c.id }, orderBy: { createdAt: 'asc' } });
      if (next) await tx.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
  return NextResponse.json({ data: { deleted: true } });
});
