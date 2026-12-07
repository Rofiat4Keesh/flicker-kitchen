import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/AccountForms';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';

export const metadata = { title: 'Sign in | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getCustomer()) redirect('/account');
  return (
    <PageShell narrow eyebrow="Welcome back" title="Sign in" intro={<>New to Flicker? <Link href={`/account/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-flicker-indigo underline">Create an account</Link>.</>}>
      <div className="rounded-2xl bg-white p-6 shadow-soft"><LoginForm next={next} /></div>
    </PageShell>
  );
}
