import Link from 'next/link';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';

export const metadata = { title: 'My account | FLICKER' };

export default function Page() {
  return <>
    <SiteHeader />
    <main className="min-h-[60vh] bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">Customer account</p>
        <h1 className="mb-8 mt-2 text-4xl font-semibold text-flicker-indigo">My account</h1>
        <div className="max-w-2xl space-y-4 rounded-2xl bg-white p-7 text-sm leading-7 text-stone-700 shadow-soft"><p>Customer sign-in and order history are coming soon.</p><p>Your cart and wishlist are already saved on this device, so you can keep shopping in the meantime.</p><div className="flex flex-wrap gap-3 pt-2"><Link href="/cart" className="rounded-full bg-flicker-indigo px-6 py-3 font-semibold text-white">View cart</Link><Link href="/wishlist" className="rounded-full border border-stone-300 px-6 py-3 font-semibold text-flicker-indigo">View wishlist</Link></div></div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
