import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@flicker/db';
import { emailCustomerResetLink } from '@flicker/db/email';
import { smtpStatus } from '@flicker/db/smtp';
import { clientIp, HttpError, RateLimiter, readJson, requireTurnstile, route } from '@/lib/http';

const byIp = new RateLimiter(5, 15 * 60_000);
const byEmail = new RateLimiter(3, 60 * 60_000);
const input = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254) });

/**
 * Self-service password reset. The response is the same whether or not an account exists,
 * so it cannot be used to discover which emails are registered.
 */
export const POST = route(async (req) => {
  if (!smtpStatus().enabled) throw new HttpError(503, 'Password reset emails are not available. Please contact support.');
  const ip = clientIp(req);
  if (byIp.blockedFor(ip)) throw new HttpError(429, 'Too many attempts. Please try again later.');
  byIp.hit(ip);
  const body = await readJson(req);
  await requireTurnstile(req, body);
  const { email } = input.parse(body);
  if (!byEmail.blockedFor(email)) {
    byEmail.hit(email);
    // In the background, so the response time does not reveal whether the account exists.
    void prisma.customer.findUnique({ where: { email }, select: { id: true } })
      .then((c) => (c ? emailCustomerResetLink(c.id, null) : false))
      .catch(() => console.error('[email] password reset email could not be queued'));
  }
  return NextResponse.json({ data: { requested: true } }, { status: 202 });
});
