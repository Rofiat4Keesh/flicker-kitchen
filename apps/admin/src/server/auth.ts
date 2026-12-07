import { prisma } from '@flicker/db';
import { burnPasswordCheck, verifyPassword } from '../lib/auth/password';
import { loginLimiters } from '../lib/auth/rate-limit';
import { createSession } from '../lib/auth/session';
import { ServiceError } from './errors';

/** Verifies credentials with rate limiting and creates a server-side session. */
export async function login(email: string, password: string, meta: { ipAddress: string; userAgent: string | null }) {
  const accountKey = `${meta.ipAddress}|${email}`;
  const wait = Math.max(
    loginLimiters.perAccount.blockedFor(accountKey),
    loginLimiters.perIp.blockedFor(meta.ipAddress),
    loginLimiters.perEmail.blockedFor(email),
  );
  if (wait > 0) {
    const err = new ServiceError(429, `Too many failed sign-in attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);
    (err as ServiceError & { retryAfter?: number }).retryAfter = wait;
    throw err;
  }
  const user = await prisma.adminUser.findUnique({ where: { email } });
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await burnPasswordCheck(password), false);
  if (!user || !ok || !user.isActive) {
    loginLimiters.perAccount.hit(accountKey);
    loginLimiters.perIp.hit(meta.ipAddress);
    loginLimiters.perEmail.hit(email);
    throw new ServiceError(401, 'Incorrect email or password.');
  }
  loginLimiters.perAccount.reset(accountKey);
  await prisma.adminUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const session = await createSession(user.id, meta);
  return { user: { id: user.id, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword }, ...session };
}
