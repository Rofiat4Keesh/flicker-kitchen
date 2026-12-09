import Link from 'next/link';
import { prisma } from '@flicker/db';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can, manageableRoles, PERMISSION_LABELS, PERMISSIONS, ROLE_LABELS, ROLES } from '@/lib/auth/permissions';

export const metadata = { title: 'Access control' };

/**
 * What each role may do. This is the same permission table the server enforces on every page and
 * API request, rendered directly from code, so it cannot drift from the real rules.
 */
export default async function AccessControlPage() {
  const admin = await requireAdmin('adminUsers:manage');
  const counts = await prisma.adminUser.groupBy({ by: ['role'], where: { isActive: true }, _count: { _all: true } });
  const active = (r: string) => counts.find((c) => c.role === r)?._count._all ?? 0;
  const mine = manageableRoles(admin.role);
  return (
    <>
      <PageHeader
        title="Access control"
        description="What each staff role can see and do. These rules are enforced on the server for every page and API request; hiding a menu item is never relied on."
        actions={<Link className="fk-btn-primary" href="/users">Manage staff</Link>}
      />
      <div className="mb-6">
        <Notice>
          Roles are fixed in this release: change what someone can do by giving them a different role on the <Link className="fk-link" href="/users">Staff</Link> page.
          You can assign: {mine.map((r) => ROLE_LABELS[r]).join(', ')}. Only a Super Admin can create or change Super Admins and Admins.
        </Notice>
      </div>
      <TableWrap caption="Permissions by role">
        <thead>
          <tr>
            <th scope="col">Permission</th>
            {ROLES.map((r) => <th key={r} scope="col" className="text-center">{ROLE_LABELS[r]}<span className="block text-[11px] font-normal normal-case tracking-normal text-stone-500">{active(r)} active</span></th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100" data-testid="access-matrix">
          {PERMISSIONS.map((p) => (
            <tr key={p}>
              <th scope="row" className="text-left text-sm font-normal normal-case tracking-normal text-stone-900">{PERMISSION_LABELS[p]}<span className="block font-mono text-[11px] text-stone-500">{p}</span></th>
              {ROLES.map((r) => (
                <td key={r} className="text-center">
                  {can(r, p) ? <span className="font-semibold text-flicker-indigo" aria-label="Allowed">✓</span> : <span className="text-stone-300" aria-label="Not allowed">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
