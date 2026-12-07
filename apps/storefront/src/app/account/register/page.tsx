import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/AccountForms';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';

export const metadata = { title: 'Create an account | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getCustomer()) redirect('/account');
  return (
    <PageShell narrow eyebrow="Join Flicker" title="Create an account" intro={<>Track orders, save addresses and keep your wishlist on every device. Already have an account? <Link href="/account/login" className="font-semibold text-flicker-indigo underline">Sign in</Link>.</>}>
      <div className="rounded-2xl bg-white p-6 shadow-soft"><RegisterForm next={next} /></div>
    </PageShell>
  );
}
