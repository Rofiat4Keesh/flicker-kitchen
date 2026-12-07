import { redirect } from 'next/navigation';
import ForcedPasswordChange from '@/components/ForcedPasswordChange';
import LogoutButton from '@/components/LogoutButton';
import { getCurrentAdmin } from '@/lib/auth/current';

export const metadata = { title: 'Choose a new password' };
export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/login');
  if (!admin.mustChangePassword) redirect('/account');
  return (
    <main className="grid min-h-screen place-items-center bg-flicker-indigo px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-flicker-cream p-7 shadow-soft sm:p-9">
        <h1 className="text-2xl font-semibold text-flicker-indigo">Choose a new password</h1>
        <p className="mb-6 mt-1 text-sm text-stone-600">
          Hello {admin.name}. You signed in with a temporary password. Choose your own password (at least 12 characters) to continue. Nobody else will know it.
        </p>
        <ForcedPasswordChange />
        <div className="mt-6 border-t border-stone-200 pt-4 text-right"><LogoutButton /></div>
      </div>
    </main>
  );
}
