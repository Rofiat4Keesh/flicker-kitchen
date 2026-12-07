import { prisma, type AdminRole } from '@flicker/db';
import { hashPassword, verifyPassword } from '../lib/auth/password';
import { notFound, ServiceError } from './errors';

const publicFields = { id: true, email: true, name: true, role: true, isActive: true, lastLoginAt: true, createdAt: true, updatedAt: true } as const;

export function listAdminUsers() {
  return prisma.adminUser.findMany({ select: publicFields, orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { name: 'asc' }] });
}

export async function getAdminUser(id: string) {
  const user = await prisma.adminUser.findUnique({ where: { id }, select: { ...publicFields, _count: { select: { sessions: true } } } });
  if (!user) throw notFound('Admin user');
  return user;
}

export async function createAdminUser(input: { email: string; name: string; role: AdminRole; password: string }) {
  const existing = await prisma.adminUser.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw new ServiceError(409, 'An admin user with this email already exists.', { email: ['Already in use.'] });
  return prisma.adminUser.create({
    data: { email: input.email, name: input.name, role: input.role, passwordHash: await hashPassword(input.password) },
    select: publicFields,
  });
}

/**
 * Updates name/role/active state. Guards: an Owner cannot demote or deactivate themselves,
 * and the last active Owner can never be demoted or deactivated.
 */
export async function updateAdminUser(actorId: string, id: string, input: { name?: string; role?: AdminRole; isActive?: boolean }) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.adminUser.findUnique({ where: { id } });
    if (!user) throw notFound('Admin user');
    const losingOwner = user.role === 'OWNER' && user.isActive && ((input.role && input.role !== 'OWNER') || input.isActive === false);
    if (id === actorId && (losingOwner || input.isActive === false || (input.role && input.role !== user.role))) {
      throw new ServiceError(400, 'You cannot change your own role or deactivate your own account.');
    }
    if (losingOwner) {
      const owners = await tx.adminUser.count({ where: { role: 'OWNER', isActive: true } });
      if (owners <= 1) throw new ServiceError(409, 'There must always be at least one active Owner.');
    }
    const updated = await tx.adminUser.update({ where: { id }, data: input, select: publicFields });
    if (input.isActive === false || (input.role && input.role !== user.role)) {
      // Force re-login so new permissions apply immediately.
      await tx.adminSession.deleteMany({ where: { adminUserId: id } });
    }
    return updated;
  });
}

export async function resetAdminPassword(id: string, password: string) {
  const user = await prisma.adminUser.findUnique({ where: { id }, select: { id: true } });
  if (!user) throw notFound('Admin user');
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id }, data: { passwordHash: await hashPassword(password) } }),
    prisma.adminSession.deleteMany({ where: { adminUserId: id } }),
  ]);
}

/** Changes the signed-in admin's own password and signs out their other sessions. */
export async function changeOwnPassword(adminId: string, currentSessionId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.adminUser.findUnique({ where: { id: adminId } });
  if (!user) throw notFound('Admin user');
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { currentPassword: ['Current password is incorrect.'] });
  }
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id: adminId }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.adminSession.deleteMany({ where: { adminUserId: adminId, id: { not: currentSessionId } } }),
  ]);
}
