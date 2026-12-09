import { NextResponse } from 'next/server';
import { resetCustomerPassword } from '@/lib/customer-auth';
import { clientIp, HttpError, RateLimiter, readJson, requireTurnstile, route } from '@/lib/http';
import { resetPasswordInput } from '@/lib/validation';

const limiter = new RateLimiter(10, 15 * 60_000);

export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) throw new HttpError(429, 'Too many attempts. Please try again later.');
  limiter.hit(ip);
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const { token, password } = resetPasswordInput.parse(body);
  await resetCustomerPassword(token, password);
  return NextResponse.json({ data: { updated: true } });
});
