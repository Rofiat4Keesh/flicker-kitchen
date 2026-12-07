import { NextResponse } from 'next/server';
import { requireCustomer } from '@/lib/customer-auth';
import { readJson, route } from '@/lib/http';
import { prisma } from '@/lib/prisma';
import { profileInput } from '@/lib/validation';

export const PATCH = route(async (req) => {
  const c = await requireCustomer();
  const input = profileInput.parse(await readJson(req));
  const updated = await prisma.customer.update({ where: { id: c.id }, data: { firstName: input.firstName, lastName: input.lastName, phone: input.phone ?? null }, select: { firstName: true, lastName: true, phone: true } });
  return NextResponse.json({ data: updated });
});
