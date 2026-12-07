import { prisma, type AdminRole } from '@flicker/db';
import { canManageRole } from '../lib/auth/permissions';
import { hashPassword, verifyPassword } from '../lib/auth/password';
import { notFound, ServiceError } from './errors';

const publicFields = {
  id: true, email: true, name: true, role: true, isActive: true, mustChangePassword: true,
  lastLoginAt: true, passwordChangedAt: true, createdAt: true, updatedAt: true,
} as const;

type Actor = { id: string; role: AdminRole };

function assertCanManage(actor: Actor, role: AdminRole) {
  if (!canManageRole(actor.role, role)) {
    throw new ServiceError(403, actor.role === 'ADMIN'
      ? 'Only a Super Admin can manage Super Admin and Admin accounts.'
      : 'You do not have permission to manage this account.');
  }
}

export function listAdminUsers() {
  return prisma.adminUser.findMany({ select: publicFields, orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { name: 'asc' }] });
}

export async function getAdminUser(id: string) {
  const user = await prisma.adminUser.findUnique({ where: { id }, select: { ...publicFields, _count: { select: { sessions: true } } } });
  if (!user) throw notFound('Admin user');
  return user;
}

/** Accounts created by another admin get a temporary password that must be changed at first sign-in. */
export async function createAdminUser(actor: Actor, input: { email: string; name: string; role: AdminRole; password: string }) {
  assertCanManage(actor, input.role);
  const existing = await prisma.adminUser.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw new ServiceError(409, 'An admin user with this email already exists.', { email: ['Already in use.'] });
  return prisma.adminUser.create({
    data: { email: input.email, name: input.name, role: input.role, passwordHash: await hashPassword(input.password), mustChangePassword: true },
    select: publicFields,
  });
}

/**
 * Updates name/role/active state. Guards: nobody can change their own role or deactivate themselves,
 * an Admin can only manage junior roles, and the last active Super Admin can never be demoted or deactivated.
 */
export async function updateAdminUser(actor: Actor, id: string, input: { name?: string; role?: AdminRole; isActive?: boolean }) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.adminUser.findUnique({ where: { id } });
    if (!user) throw notFound('Admin user');
    const changesRole = Boolean(input.role && input.role !== user.role);
    if (id === actor.id && (changesRole || input.isActive === false)) {
      throw new ServiceError(400, 'You cannot change your own role or deactivate your own account.');
    }
    if (id !== actor.id) {
      assertCanManage(actor, user.role);
      if (input.role) assertCanManage(actor, input.role);
    }
    const losingSuperAdmin = user.role === 'SUPER_ADMIN' && user.isActive && (changesRole || input.isActive === false);
    if (losingSuperAdmin) {
      const count = await tx.adminUser.count({ where: { role: 'SUPER_ADMIN', isActive: true } });
      if (count <= 1) throw new ServiceError(409, 'There must always be at least one active Super Admin.');
    }
    const updated = await tx.adminUser.update({ where: { id }, data: input, select: publicFields });
    if (input.isActive === false || changesRole) {
      // Force re-login so new permissions apply immediately.
      await tx.adminSession.deleteMany({ where: { adminUserId: id } });
    }
    return updated;
  });
}

/** Sets a temporary password for another admin; they must change it at next sign-in. */
export async function resetAdminPassword(actor: Actor, id: string, password: string) {
  const user = await prisma.adminUser.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user) throw notFound('Admin user');
  if (id === actor.id) throw new ServiceError(400, 'Use "My account" to change your own password.');
  assertCanManage(actor, user.role);
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true } }),
    prisma.adminSession.deleteMany({ where: { adminUserId: id } }),
  ]);
}

/** Changes the signed-in admin's own password, clears the temporary-password flag and signs out other sessions. */
export async function changeOwnPassword(adminId: string, currentSessionId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.adminUser.findUnique({ where: { id: adminId } });
  if (!user) throw notFound('Admin user');
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { currentPassword: ['Current password is incorrect.'] });
  }
  if (currentPassword === newPassword) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { newPassword: ['Choose a password different from your current one.'] });
  }
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id: adminId }, data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: new Date() } }),
    prisma.adminSession.deleteMany({ where: { adminUserId: adminId, id: { not: currentSessionId } } }),
  ]);
}
