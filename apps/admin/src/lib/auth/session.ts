/**
 * Server-side sessions. The browser only holds a random token in an httpOnly cookie;
 * the database stores a SHA-256 hash of it, so a database leak does not expose live sessions.
 */
import { createHash, randomBytes } from 'node:crypto';
import { prisma, type AdminRole } from '@flicker/db';
import { config } from '../config';

export type SessionAdmin = { id: string; email: string; name: string; role: AdminRole; mustChangePassword: boolean; sessionId: string };

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(adminUserId: string, meta: { ipAddress?: string | null; userAgent?: string | null }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);
  await prisma.adminSession.create({
    data: {
      tokenHash: hashToken(token),
      adminUserId,
      expiresAt,
      ipAddress: meta.ipAddress?.slice(0, 100) ?? null,
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
    },
  });
  // Opportunistic clean-up of expired sessions.
  await prisma.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return { token, expiresAt };
}

/** Resolves a session token to an active admin, or null if missing, expired, revoked or deactivated. */
export async function getSessionAdmin(token: string | undefined | null): Promise<SessionAdmin | null> {
  if (!token || token.length > 200) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { adminUser: { select: { id: true, email: true, name: true, role: true, isActive: true, mustChangePassword: true } } },
  });
  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.adminSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  if (!session.adminUser.isActive) return null;
  const { id, email, name, role, mustChangePassword } = session.adminUser;
  return { id, email, name, role, mustChangePassword, sessionId: session.id };
}

export async function revokeSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await prisma.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export function sessionCookieOptions(expiresAt: Date, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/admin',
    expires: expiresAt,
  };
}
