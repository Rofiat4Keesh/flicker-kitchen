import { NextResponse } from 'next/server';
import { changeCustomerPassword, requireCustomer } from '@/lib/customer-auth';
import { readJson, route } from '@/lib/http';
import { changePasswordInput } from '@/lib/validation';

export const POST = route(async (req) => {
  const c = await requireCustomer();
  const { currentPassword, newPassword } = changePasswordInput.parse(await readJson(req));
  await changeCustomerPassword(c, currentPassword, newPassword);
  return NextResponse.json({ data: { updated: true } });
});
