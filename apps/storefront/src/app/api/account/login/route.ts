import { NextResponse } from 'next/server';
import { cookieOptions, CUSTOMER_COOKIE, loginCustomer } from '@/lib/customer-auth';
import { clientIp, isSecureRequest, readJson, requireTurnstile, route } from '@/lib/http';
import { loginInput } from '@/lib/validation';

export const POST = route(async (req) => {
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const { email, password } = loginInput.parse(body);
  const { customer, token, expiresAt } = await loginCustomer(email, password, clientIp(req));
  const res = NextResponse.json({ data: { id: customer.id, email: customer.email, firstName: customer.firstName } });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(expiresAt, isSecureRequest(req)));
  return res;
});
