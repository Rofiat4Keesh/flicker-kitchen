import { NextResponse } from 'next/server';
import { requireCustomer } from '@/lib/customer-auth';
import { HttpError, readJson, route } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { addressInput } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const c = await requireCustomer();
  return NextResponse.json({ data: await prisma.customerAddress.findMany({ where: { customerId: c.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }) });
});

export const POST = route(async (req) => {
  const c = await requireCustomer();
  const input = addressInput.parse(await readJson(req));
  const count = await prisma.customerAddress.count({ where: { customerId: c.id } });
  if (count >= 10) throw new HttpError(400, 'You can save up to 10 addresses.');
  const makeDefault = input.isDefault || count === 0;
  const created = await prisma.$transaction(async (tx) => {
    if (makeDefault) await tx.customerAddress.updateMany({ where: { customerId: c.id }, data: { isDefault: false } });
    return tx.customerAddress.create({ data: { ...input, isDefault: makeDefault, customerId: c.id } });
  });
  return NextResponse.json({ data: created }, { status: 201 });
});
