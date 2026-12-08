import NavShell, { type NavItem } from '@/components/NavShell';
import { requireAdmin } from '@/lib/auth/current';
import { can, ROLE_LABELS, type Permission } from '@/lib/auth/permissions';

export const dynamic = 'force-dynamic';

const NAV: (NavItem & { permission: Permission })[] = [
  { href: '/', label: 'Dashboard', permission: 'dashboard:view' },
  { href: '/orders', label: 'Orders', permission: 'orders:view' },
  { href: '/products', label: 'Products', permission: 'products:manage' },
  { href: '/categories', label: 'Categories', permission: 'categories:manage' },
  { href: '/inventory', label: 'Inventory', permission: 'inventory:manage' },
  { href: '/customers', label: 'Customers', permission: 'customers:view' },
  { href: '/reviews', label: 'Reviews', permission: 'reviews:moderate' },
  { href: '/shipping', label: 'Shipping', permission: 'shipping:manage' },
  { href: '/suppliers', label: 'Suppliers', permission: 'shipping:manage' },
  { href: '/currency', label: 'Currency', permission: 'pricing:manage' },
  { href: '/policies', label: 'Policies', permission: 'policies:manage' },
  { href: '/cookies', label: 'Cookie consent', permission: 'policies:manage' },
  { href: '/users', label: 'Admin users', permission: 'adminUsers:manage' },
  { href: '/audit', label: 'Audit log', permission: 'audit:view' },
  { href: '/settings', label: 'Settings', permission: 'settings:view' },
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
