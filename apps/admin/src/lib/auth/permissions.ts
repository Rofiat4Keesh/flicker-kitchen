/**
 * Role-based permissions. This is the single source of truth and is enforced on the server
 * in every API route handler and page (see lib/api.ts and lib/auth/current.ts).
 */
import type { AdminRole } from '@flicker/db';

export const PERMISSIONS = [
  'dashboard:view',
  'products:manage',
  'categories:manage',
  'inventory:manage',
  'orders:view',
  'orders:update',
  'customers:view',
  'adminUsers:manage',
  'settings:view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const STAFF: readonly Permission[] = [
  'dashboard:view',
  'products:manage',
  'categories:manage',
  'inventory:manage',
  'orders:view',
  'orders:update',
  'customers:view',
];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  STAFF,
};

export function can(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const ROLE_LABELS: Record<AdminRole, string> = { OWNER: 'Owner', STAFF: 'Staff' };
