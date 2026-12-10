/**
 * Role-based permissions. This is the single source of truth and is enforced on the server
 * in every API route handler and page (see lib/api.ts and lib/auth/current.ts).
 * Hiding a link in the interface is never relied on for security.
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
  'customers:support',
  'adminUsers:manage',
  'settings:view',
  'policies:manage',
  'policies:publish',
  'audit:view',
  'pricing:manage',
  'reviews:moderate',
  'shipping:manage',
  'reports:view',
  'payments:view',
  'supplierOrders:approve',
  'integrations:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES: readonly AdminRole[] = ['SUPER_ADMIN', 'ADMIN', 'PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  // Everything except system settings. Admin-user management is limited to junior roles (see admin-users service).
  ADMIN: PERMISSIONS.filter((p) => p !== 'settings:view'),
  PRODUCT_MANAGER: ['dashboard:view', 'products:manage', 'categories:manage', 'inventory:manage', 'reviews:moderate'],
  ORDER_MANAGER: ['dashboard:view', 'orders:view', 'orders:update', 'customers:view', 'inventory:manage', 'shipping:manage', 'reports:view', 'payments:view'],
  FINANCE_MANAGER: ['dashboard:view', 'orders:view', 'customers:view', 'pricing:manage', 'shipping:manage', 'reports:view', 'payments:view'],
  SUPPORT_STAFF: ['dashboard:view', 'orders:view', 'customers:view', 'customers:support', 'reviews:moderate'],
};

export function can(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** Roles that `actor` may create, edit, reset or deactivate. Only a Super Admin may manage Super Admins and Admins. */
export function manageableRoles(actor: AdminRole): readonly AdminRole[] {
  if (actor === 'SUPER_ADMIN') return ROLES;
  if (actor === 'ADMIN') return ['PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'];
  return [];
}

export function canManageRole(actor: AdminRole, target: AdminRole): boolean {
  return manageableRoles(actor).includes(target);
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  PRODUCT_MANAGER: 'Product Manager',
  ORDER_MANAGER: 'Order Manager',
  FINANCE_MANAGER: 'Finance Manager',
  SUPPORT_STAFF: 'Support Staff',
};

/** Plain-English description of each permission, shown on the Access Control page. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard:view': 'See the dashboard and notifications',
  'products:manage': 'Add, edit, publish and archive products and images',
  'categories:manage': 'Manage categories',
  'inventory:manage': 'Adjust stock levels',
  'orders:view': 'See orders',
  'orders:update': 'Update order status, shipments and delivery quotes',
  'customers:view': 'See customer records',
  'customers:support': 'Customer support actions (password reset links)',
  'integrations:manage': 'API & integration credentials (add, replace, delete, test connections)',
  'adminUsers:manage': 'Manage staff accounts and see access control',
  'settings:view': 'System settings, system health, emails and integrations',
  'policies:manage': 'Edit policy drafts and cookie consent',
  'policies:publish': 'Publish policies',
  'audit:view': 'See the activity log',
  'pricing:manage': 'Manage currencies and exchange rates',
  'reviews:moderate': 'Moderate product reviews',
  'shipping:manage': 'Manage shipping zones, couriers and suppliers',
  'reports:view': 'See sales reports and download CSV exports',
  'payments:view': 'See payment attempts and MPGS gateway results',
  'supplierOrders:approve': 'Approve or reject sending paid orders to CJdropshipping, retry and sync supplier orders',
};
