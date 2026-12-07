import { ChangeOwnPasswordForm } from '@/components/UserForms';
import { Badge, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';

export const metadata = { title: 'My account' };

export default async function AccountPage() {
  const admin = await requireAdmin();
  return (
    <>
      <PageHeader title="My account" description={admin.email} actions={<Badge value={admin.role} />} />
      <section className="fk-card max-w-xl" aria-labelledby="pw">
        <h2 id="pw" className="mb-4 text-lg font-semibold text-flicker-indigo">Change password</h2>
        <ChangeOwnPasswordForm />
      </section>
    </>
  );
}
