import Link from 'next/link';
import { CreateUserForm } from '@/components/UserForms';
import { Badge, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { roleOptions } from '@/lib/role-options';
import { listAdminUsers } from '@/server/admin-users';

export const metadata = { title: 'Admin users' };

export default async function UsersPage() {
  const admin = await requireAdmin('adminUsers:manage');
  const users = await listAdminUsers();
  return (
    <>
      <PageHeader title="Admin users" description={admin.role === 'SUPER_ADMIN' ? 'Manage every admin account and role.' : 'You can manage Product, Order, Finance and Support staff. Only a Super Admin can manage Super Admins and Admins.'} />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <TableWrap caption="Admin users">
            <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td><Link className="fk-link" href={`/users/${u.id}`}>{u.name}</Link>{u.id === admin.id && <span className="ml-1 text-xs text-stone-500">(you)</span>}<div className="text-xs text-stone-500">{u.email}</div></td>
                  <td><Badge value={u.role} />{u.mustChangePassword && <div className="mt-1 text-xs text-[#9a4528]">Temporary password</div>}</td>
                  <td><Badge value={u.isActive ? 'ACTIVE' : 'ARCHIVED'} label={u.isActive ? 'Active' : 'Deactivated'} /></td>
                  <td className="whitespace-nowrap text-stone-600">{formatDate(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
        <section className="fk-card xl:col-span-2" aria-labelledby="new-user">
          <h2 id="new-user" className="mb-4 text-lg font-semibold text-flicker-indigo">Add admin user</h2>
          <CreateUserForm roles={roleOptions(admin.role)} />
        </section>
      </div>
    </>
  );
}
