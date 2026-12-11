import NavShell, { type NavItem } from '@/components/NavShell';
import { requireAdmin } from '@/lib/auth/current';
import { can, ROLE_LABELS, type Permission } from '@/lib/auth/permissions';

export const dynamic = 'force-dynamic';

const NAV: (NavItem & { permission: Permission })[] = [
  // Main
  { href: '/', label: 'Dashboard', permission: 'dashboard:view' },
  { href: '/notifications', label: 'Notifications', permission: 'dashboard:view' },
  { href: '/orders', label: 'Orders', permission: 'orders:view' },
  { href: '/products', label: 'Products', permission: 'products:manage' },
  { href: '/categories', label: 'Categories', permission: 'categories:manage' },
  { href: '/inventory', label: 'Stock', permission: 'inventory:manage' },
  { href: '/customers', label: 'Customers', permission: 'customers:view' },
  { href: '/reviews', label: 'Reviews', permission: 'reviews:moderate' },
  // Money
  { href: '/payments', label: 'Payments', permission: 'payments:view' },
  { href: '/reports', label: 'Reports', permission: 'reports:view' },
  { href: '/currency', label: 'Currency', permission: 'pricing:manage' },
  // Team & Access
  { href: '/users', label: 'Staff', permission: 'adminUsers:manage' },
  { href: '/access-control', label: 'Access Control', permission: 'adminUsers:manage' },
  { href: '/audit', label: 'Activity', permission: 'audit:view' },
  // System
  { href: '/system-health', label: 'System Health', permission: 'settings:view' },
  { href: '/emails', label: 'Emails', permission: 'settings:view' },
  { href: '/integrations', label: 'API & Integrations', permission: 'integrations:manage' },
  { href: '/settings', label: 'Settings', permission: 'settings:view' },
  // More
  { href: '/shipping', label: 'Shipping', permission: 'shipping:manage' },
  { href: '/suppliers', label: 'Suppliers', permission: 'shipping:manage' },
  { href: '/cj', label: 'CJdropshipping', permission: 'products:manage' },
  { href: '/cj/review', label: 'Kitchen review (CJ)', permission: 'products:manage' },
  { href: '/policies', label: 'Policies', permission: 'policies:manage' },
  { href: '/cookies', label: 'Cookie consent', permission: 'policies:manage' },
];

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const items = NAV.filter((n) => can(admin.role, n.permission)).map(({ href, label }) => ({ href, label }));
  return (
    <NavShell items={items} user={{ name: admin.name, email: admin.email, roleLabel: ROLE_LABELS[admin.role] }}>
      {children}
    </NavShell>
  );
}
