import { NextResponse } from 'next/server';
import { cookieOptions, createCustomerSession, CUSTOMER_COOKIE, registerCustomer } from '@/lib/customer-auth';
import { clientIp, HttpError, isSecureRequest, RateLimiter, readJson, requireTurnstile, route } from '@/lib/http';
import { registerInput } from '@/lib/validation';

const limiter = new RateLimiter(10, 60 * 60_000);

export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) throw new HttpError(429, 'Too many accounts created from this connection. Please try again later.');
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const input = registerInput.parse(body);
  limiter.hit(ip);
  const customer = await registerCustomer(input);
  const { token, expiresAt } = await createCustomerSession(customer.id);
  const res = NextResponse.json({ data: { id: customer.id, email: customer.email, firstName: customer.firstName } }, { status: 201 });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(expiresAt, isSecureRequest(req)));
  return res;
});
