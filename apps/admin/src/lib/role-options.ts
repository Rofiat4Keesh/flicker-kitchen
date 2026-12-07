import type { AdminRole } from '@flicker/db';
import { manageableRoles, ROLE_LABELS } from './auth/permissions';

const HINTS: Record<AdminRole, string> = {
  SUPER_ADMIN: 'Full access, including all admin accounts, roles and system settings.',
  ADMIN: 'Products, orders, inventory, customers, policies and junior staff accounts. Cannot manage Super Admins or Admins.',
  PRODUCT_MANAGER: 'Products, categories, images and inventory.',
  ORDER_MANAGER: 'Orders, fulfilment, inventory and customer details.',
  FINANCE_MANAGER: 'Read-only orders and customers for reconciliation.',
  SUPPORT_STAFF: 'Read-only orders and customers to help shoppers.',
};

export function roleOptions(actor: AdminRole) {
  return manageableRoles(actor).map((r) => ({ value: r, label: ROLE_LABELS[r], hint: HINTS[r] }));
}
