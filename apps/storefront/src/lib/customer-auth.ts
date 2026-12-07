/**
 * Customer accounts for the Storefront. Completely separate from Admin Portal authentication:
 * different table, different cookie (fk_customer_session, path /) and no admin permissions.
 * The browser holds a random token; the database stores only its SHA-256 hash.
 */
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { burnPasswordCheck, hashPassword, verifyPassword } from '@flicker/db/password';
import { prisma } from './prisma';
import { HttpError, RateLimiter } from './http';

export const CUSTOMER_COOKIE = 'fk_customer_session';
const SESSION_DAYS = 30;

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

const perAccount = new RateLimiter(5, 15 * 60_000);
const perIp = new RateLimiter(30, 15 * 60_000);

export type SessionCustomer = { id: string; email: string; firstName: string | null; lastName: string | null; phone: string | null; sessionId: string };

export function cookieOptions(expires: Date, secure: boolean) {
  return { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', expires };
}

export async function createCustomerSession(customerId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.customerSession.create({ data: { tokenHash: sha256(token), customerId, expiresAt } });
  await prisma.customerSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return { token, expiresAt };
}

export async function customerFromToken(token: string | undefined | null): Promise<SessionCustomer | null> {
  if (!token || token.length > 200) return null;
  const s = await prisma.customerSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { customer: { select: { id: true, email: true, firstName: true, lastName: true, phone: true, isActive: true, passwordHash: true } } },
  });
  if (!s) return null;
  if (s.expiresAt <= new Date()) {
    await prisma.customerSession.deleteMany({ where: { id: s.id } });
    return null;
  }
  if (!s.customer.isActive || !s.customer.passwordHash) return null;
  const { id, email, firstName, lastName, phone } = s.customer;
  return { id, email, firstName, lastName, phone, sessionId: s.id };
}

/** The signed-in customer for server components and route handlers, or null. */
export async function getCustomer(): Promise<SessionCustomer | null> {
  try {
    return await customerFromToken((await cookies()).get(CUSTOMER_COOKIE)?.value);
  } catch {
    return null;
  }
}

export async function requireCustomer(): Promise<SessionCustomer> {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, 'Please sign in to continue.');
  return c;
}

export async function revokeCustomerSession(token: string | undefined) {
  if (token) await prisma.customerSession.deleteMany({ where: { tokenHash: sha256(token) } });
}

/**
 * Registers a customer. A guest customer record created by an earlier guest checkout with the same
 * email is upgraded (keeping its order history), but only if it has no password yet.
 */
export async function registerCustomer(input: { email: string; password: string; firstName: string; lastName: string; phone?: string }) {
  const existing = await prisma.customer.findUnique({ where: { email: input.email } });
  if (existing?.passwordHash) throw new HttpError(409, 'An account with this email already exists. Sign in instead.', { email: ['Already registered.'] });
  const data = { firstName: input.firstName, lastName: input.lastName, phone: input.phone ?? existing?.phone ?? null, passwordHash: await hashPassword(input.password), isActive: true };
  return existing
    ? prisma.customer.update({ where: { id: existing.id }, data })
    : prisma.customer.create({ data: { email: input.email, ...data } });
}

export async function loginCustomer(email: string, password: string, ip: string) {
  const key = `${ip}|${email}`;
  const wait = Math.max(perAccount.blockedFor(key), perIp.blockedFor(ip));
  if (wait > 0) throw new HttpError(429, `Too many sign-in attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);
  const c = await prisma.customer.findUnique({ where: { email } });
  const ok = c?.passwordHash ? await verifyPassword(password, c.passwordHash) : (await burnPasswordCheck(password), false);
  if (!c || !ok || !c.isActive) {
    perAccount.hit(key);
    perIp.hit(ip);
    throw new HttpError(401, 'Incorrect email or password.');
  }
  perAccount.reset(key);
  await prisma.customer.update({ where: { id: c.id }, data: { lastLoginAt: new Date() } });
  return { customer: c, ...(await createCustomerSession(c.id)) };
}

export async function changeCustomerPassword(c: SessionCustomer, currentPassword: string, newPassword: string) {
  const row = await prisma.customer.findUniqueOrThrow({ where: { id: c.id } });
  if (!row.passwordHash || !(await verifyPassword(currentPassword, row.passwordHash))) {
    throw new HttpError(400, 'Please correct the highlighted fields.', { currentPassword: ['Current password is incorrect.'] });
  }
  await prisma.$transaction([
    prisma.customer.update({ where: { id: c.id }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.customerSession.deleteMany({ where: { customerId: c.id, id: { not: c.sessionId } } }),
  ]);
}

/** Uses a one-time reset link (created by Flicker support in the Admin Portal). Signs out every session. */
export async function resetCustomerPassword(token: string, password: string) {
  const row = await prisma.customerPasswordReset.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.usedAt || row.expiresAt <= new Date()) throw new HttpError(400, 'This reset link is invalid or has expired. Please contact us for a new one.');
  const used = await prisma.customerPasswordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count === 0) throw new HttpError(400, 'This reset link has already been used.');
  await prisma.$transaction([
    prisma.customer.update({ where: { id: row.customerId }, data: { passwordHash: await hashPassword(password) } }),
    prisma.customerSession.deleteMany({ where: { customerId: row.customerId } }),
  ]);
}
