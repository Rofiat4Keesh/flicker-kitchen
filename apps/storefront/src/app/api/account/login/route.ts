import { NextResponse } from 'next/server';
import { cookieOptions, CUSTOMER_COOKIE, loginCustomer } from '@/lib/customer-auth';
import { clientIp, isSecureRequest, readJson, route } from '@/lib/http';
import { loginInput } from '@/lib/validation';

export const POST = route(async (req) => {
  const { email, password } = loginInput.parse(await readJson(req));
  const { customer, token, expiresAt } = await loginCustomer(email, password, clientIp(req));
  const res = NextResponse.json({ data: { id: customer.id, email: customer.email, firstName: customer.firstName } });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(expiresAt, isSecureRequest(req)));
  return res;
});
