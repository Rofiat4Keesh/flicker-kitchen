import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EditUserForm, ResetPasswordForm } from '@/components/UserForms';
import { Badge, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { canManageRole } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { roleOptions } from '@/lib/role-options';
import { getAdminUser } from '@/server/admin-users';
import { ServiceError } from '@/server/errors';

export const metadata = { title: 'Admin user' };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin('adminUsers:manage');
  const { id } = await params;
  const u = await getAdminUser(id).catch((e) => {
    if (e instanceof ServiceError && e.status === 404) notFound();
    throw e;
  });
  const isSelf = u.id === admin.id;
  const manageable = isSelf || canManageRole(admin.role, u.role);
  const options = roleOptions(admin.role);
  if (isSelf && !options.some((o) => o.value === u.role)) options.unshift({ value: u.role, label: u.role, hint: '' });
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/users" className="fk-link">← Admin users</Link></p>
      <PageHeader title={u.name} description={`${u.email} · created ${formatDate(u.createdAt, false)} · last sign-in ${formatDate(u.lastLoginAt)}`} actions={<Badge value={u.role} />} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="fk-card" aria-labelledby="details"><h2 id="details" className="mb-4 text-lg font-semibold text-flicker-indigo">Details &amp; access</h2>{manageable ? <EditUserForm user={u} isSelf={isSelf} roles={options} /> : <p className="text-sm text-stone-600">Only a Super Admin can change this account.</p>}</section>
        <section className="fk-card" aria-labelledby="pw">
          <h2 id="pw" className="mb-4 text-lg font-semibold text-flicker-indigo">Reset password</h2>
          {!manageable ? <p className="text-sm text-stone-600">Only a Super Admin can reset this password.</p> : isSelf ? <p className="text-sm text-stone-600">Change your own password from <Link className="fk-link" href="/account">your account</Link>.</p> : <ResetPasswordForm userId={u.id} />}
          <p className="mt-4 text-xs text-stone-500">Active sessions: {u._count.sessions}</p>
        </section>
      </div>
    </>
  );
}
