import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import { getCurrentAdmin } from '@/lib/auth/current';

export const metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect('/');
  return (
    <main className="grid min-h-screen place-items-center bg-flicker-green px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center text-white">
          <p className="text-4xl font-black tracking-[-.07em]">FLICKER</p>
          <p className="mt-1 text-[10px] font-semibold tracking-[.3em] text-white/70">KITCHEN SYNERGY LTD · ADMIN PORTAL</p>
        </div>
        <div className="rounded-3xl bg-flicker-ivory p-7 shadow-soft sm:p-9">
          <h1 className="text-2xl font-semibold text-flicker-green">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-stone-600">For authorised Flicker Kitchen staff only.</p>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
