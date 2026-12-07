import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import Logo from '@/components/Logo';
import { getCurrentAdmin } from '@/lib/auth/current';

export const metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect('/');
  return (
    <main className="grid min-h-screen place-items-center bg-flicker-indigo px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center text-white">
          <Logo tone="light" size="lg" subtitle="KITCHEN SYNERGY LTD · ADMIN PORTAL" />
        </div>
        <div className="rounded-3xl bg-flicker-cream p-7 shadow-soft sm:p-9">
          <h1 className="text-2xl font-semibold text-flicker-indigo">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-stone-600">For authorised Flicker Kitchen staff only.</p>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
